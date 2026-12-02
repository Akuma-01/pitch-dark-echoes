import type { StoredReunionAttempt } from '../reunion/reunionService';
import {
  contribute,
  dayKey,
  emptyDay,
  emptyIndex,
  indexKey,
  read,
  userKey,
} from '../community/community';
import type {
  PublicRun,
  RunStatus,
  VerificationReasonCode,
  VerifiedResult,
} from '../../shared/runs/types';
export type StoredRun = PublicRun & {
  userId: string;
  startRequestId: string;
  receipts: { sequence: number; batchId: string; digest: string }[];
  submissionDigest?: string;
  reasonCode?: VerificationReasonCode;
  timeoutRecorded?: true;
};
export const completionKey = (runId: string) => 'runs:completion:1:' + runId;
export class RunTransactionConflictError extends Error {}
export type UserRuns = {
  current?: StoredRun;
  reunionAttempt?: StoredReunionAttempt;
  ranked: Record<
    string,
    {
      runId: string;
      status: RunStatus;
      contributed?: boolean;
      result?: VerifiedResult;
    }
  >;
};
export interface RunStore {
  change<T>(userId: string, operation: (state: UserRuns) => T): Promise<T>;
}
export interface RedisRuns {
  get(key: string): Promise<string | undefined>;
  watch(key: string): Promise<{
    watch(...keys: string[]): Promise<unknown>;
    mSet(values: Record<string, string>): Promise<unknown>;
    multi(): Promise<void>;
    set(key: string, value: string): Promise<unknown>;
    exec(): Promise<unknown[]>;
    unwatch(): Promise<unknown>;
    discard(): Promise<unknown>;
  }>;
}
export function redisRunStore(redis: RedisRuns): RunStore {
  return {
    async change(userId, operation) {
      const key = userKey(userId);
      const maxAttempts = 5;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const tx = await redis.watch(key);
        let queued = false,
          executed = false;
        try {
          const raw = await redis.get(key);
          const state: UserRuns = raw ? JSON.parse(raw) : { ranked: {} };
          const result = operation(state);
          // Project verified runs alongside an atomic per-run completion marker so concurrent retries never double-count.
          const pending = Object.values(state.ranked).filter(
            (r) => r.status === 'verified' && r.result && !r.contributed
          );
          const writes: Record<string, string> = {};
          if (pending.length) {
            const days = pending.map((r) =>
              dayKey(r.result!.challengeId.split(':')[0]!)
            );
            const completionKeys = pending.map((r) => completionKey(r.runId));
            await tx.watch(indexKey, ...new Set(days), ...completionKeys);
            const index = await read(redis, indexKey, emptyIndex());
            for (const entry of pending) {
              const runResult = entry.result!;
              const cKey = completionKey(entry.runId);
              const recorded = writes[cKey] ?? (await redis.get(cKey));
              const dKey = dayKey(runResult.challengeId.split(':')[0]!);
              const day = writes[dKey]
                ? JSON.parse(writes[dKey])
                : await read(redis, dKey, emptyDay());
              const alreadyCounted =
                day.players.some((p: { userId: string }) => p.userId === runResult.userId) ||
                Boolean(recorded && index.total > 0);
              if (!alreadyCounted) {
                contribute(index, day, runResult);
                writes[dKey] = JSON.stringify(day);
                writes[cKey] = runResult.challengeId;
              }
              entry.contributed = true;
            }
            writes[indexKey] = JSON.stringify(index);
          }
          await tx.multi();
          queued = true;
          if (pending.length)
            await tx.mSet({ ...writes, [key]: JSON.stringify(state) });
          else await tx.set(key, JSON.stringify(state));
          const replies = await tx.exec();
          executed = true;
          if (replies.length !== 1 || replies[0] !== 'OK')
            throw new RunTransactionConflictError(
              'Run transaction conflict; retry request.'
            );
          return result;
        } catch (error) {
          if (
            error instanceof RunTransactionConflictError &&
            attempt + 1 < maxAttempts
          ) {
            continue;
          }
          throw error;
        } finally {
          if (queued && !executed) await tx.discard().catch(() => undefined);
          await tx.unwatch().catch(() => undefined);
        }
      }
      throw new RunTransactionConflictError(
        'Run transaction conflict; retry request.'
      );
    },
  };
}
