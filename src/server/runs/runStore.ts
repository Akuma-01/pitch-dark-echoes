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
  VerifiedResult,
} from '../../shared/runs/types';
export type StoredRun = PublicRun & {
  userId: string;
  startRequestId: string;
  receipts: { sequence: number; batchId: string; digest: string }[];
  submissionDigest?: string;
  timeoutRecorded?: true;
};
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
      const tx = await redis.watch(key);
      let queued = false,
        executed = false;
      try {
        const raw = await redis.get(key);
        const state: UserRuns = raw ? JSON.parse(raw) : { ranked: {} };
        const result = operation(state);
        // Also project pre-upgrade verified runs on their owner’s next visit.
        const pending = Object.values(state.ranked).filter(
          (r) => r.status === 'verified' && r.result && !r.contributed
        );
        const writes: Record<string, string> = {};
        if (pending.length) {
          const days = pending.map((r) =>
            dayKey(r.result!.challengeId.split(':')[0]!)
          );
          await tx.watch(indexKey, ...new Set(days));
          const index = await read(redis, indexKey, emptyIndex());
          for (const entry of pending) {
            const result = entry.result!;
            const key = dayKey(result.challengeId.split(':')[0]!);
            const day = writes[key]
              ? JSON.parse(writes[key])
              : await read(redis, key, emptyDay());
            contribute(index, day, result);
            writes[key] = JSON.stringify(day);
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
          throw new Error('Run transaction conflict; retry request.');
        return result;
      } finally {
        if (queued && !executed) await tx.discard().catch(() => undefined);
        await tx.unwatch().catch(() => undefined);
      }
    },
  };
}
