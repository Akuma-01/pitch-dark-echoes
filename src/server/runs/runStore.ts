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
};
export type UserRuns = {
  current?: StoredRun;
  ranked: Record<
    string,
    { runId: string; status: RunStatus; result?: VerifiedResult }
  >;
};
export interface RunStore {
  change<T>(userId: string, operation: (state: UserRuns) => T): Promise<T>;
}
export interface RedisRuns {
  get(key: string): Promise<string | undefined>;
  watch(key: string): Promise<{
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
      const key = `runs:user:1:${userId}`;
      const tx = await redis.watch(key);
      let queued = false,
        executed = false;
      try {
        const raw = await redis.get(key);
        const state: UserRuns = raw ? JSON.parse(raw) : { ranked: {} };
        const result = operation(state);
        await tx.multi();
        queued = true;
        await tx.set(key, JSON.stringify(state));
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
