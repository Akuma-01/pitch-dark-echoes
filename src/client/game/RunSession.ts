import {
  appendAction,
  compress,
  expand,
  isPrefix,
  validateActions,
  type Action,
  type RleAction,
} from '../../shared/runs/actions';
import { replay } from '../../shared/runs/replay';
import { decodeMaze } from '../../shared/challenge/dailyChallenge';
import { gameConfig } from '../../shared/config/gameConfig';
import { copy } from '../../shared/copy';
import type {
  ActiveResponse,
  PublicRun,
  SyncRequest,
} from '../../shared/runs/types';
export class RunRequestError extends Error {
  constructor(readonly status: number) {
    super(status === 401 ? copy.signIn : copy.runRequestFailed);
  }
}
export async function runRequest<T>(path: string, body?: unknown): Promise<T> {
  const abort = new AbortController();
  const timeout = setTimeout(
    () => abort.abort(),
    gameConfig.run.requestTimeoutMs
  );
  try {
    const response = await fetch(
      '/api/runs/' + path,
      body === undefined
        ? { cache: 'no-store', signal: abort.signal }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: abort.signal,
          }
    );
    if (!response.ok) throw new RunRequestError(response.status);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}
export class RunSession {
  actions: RleAction[];
  private acknowledged: number;
  private count = 0;
  private pulses = 0;
  private pending: SyncRequest | undefined;
  private busy: Promise<void> | undefined;
  private disposed = false;
  private finishing = false;
  constructor(
    public run: PublicRun,
    private changed: (run: PublicRun) => void,
    private failed: (message: string) => void
  ) {
    this.actions = structuredClone(run.actions);
    this.acknowledged = expand(run.actions).length;
    try {
      const cached = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        cached?.challengeId === run.challenge.challenge.id &&
        isPrefix(expand(run.actions), expand(cached.actions))
      ) {
        replay(decodeMaze(run.challenge.maze), cached.actions);
        this.actions = cached.actions;
      }
    } catch {
      /* The server checkpoint remains usable without local storage. */
    }
    const checked = validateActions(this.actions);
    this.count = checked.count;
    this.pulses = checked.pulses;
  }
  private get key() {
    return `pitch-dark:run:${this.run.runId}`;
  }
  private save() {
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({
          challengeId: this.run.challenge.challenge.id,
          actions: this.actions,
        })
      );
    } catch {
      /* Checkpoints remain the recovery fallback. */
    }
  }
  canRecord = (action: Action): boolean => {
    const last = this.actions.at(-1);
    const merged =
      action.type === 'move' &&
      last?.type === 'move' &&
      last.direction === action.direction &&
      last.steps < gameConfig.run.maxRleSteps;
    const allowed =
      this.count < gameConfig.run.maxActions &&
      (action.type !== 'sonar' || this.pulses < gameConfig.run.maxPulses) &&
      (merged || this.actions.length < gameConfig.run.maxEntries);
    if (!allowed) this.failed(copy.runLimit);
    return allowed;
  };
  record = (action: Action) => {
    this.count++;
    if (action.type === 'sonar') this.pulses++;
    appendAction(this.actions, action);
    this.save();
    if (this.count - this.acknowledged >= gameConfig.run.checkpointActions)
      void this.flush();
  };
  flush(force = false): Promise<void> {
    if (this.busy)
      return force ? this.busy.then(() => this.flush(true)) : this.busy;
    const operation = async () => {
      try {
        let all = expand(this.actions);
        while (
          this.run.status === 'active' &&
          all.length > this.acknowledged &&
          (force ||
            all.length - this.acknowledged >= gameConfig.run.checkpointActions)
        ) {
          this.pending ??= {
            runId: this.run.runId,
            sequence: this.run.sequence + 1,
            batchId: crypto.randomUUID(),
            actions: compress(
              all.slice(
                this.acknowledged,
                this.acknowledged + gameConfig.run.checkpointActions
              )
            ),
          };
          const response = await runRequest<PublicRun>('sync', this.pending);
          const count = expand(response.actions).length;
          if (!isPrefix(expand(response.actions), expand(this.actions)))
            throw new Error(copy.runConflict);
          this.run = response;
          this.acknowledged = count;
          this.pending = undefined;
          all = expand(this.actions);
          if (response.status !== 'active') {
            this.end(response);
            return;
          }
          if (!this.disposed) this.failed('');
        }
      } catch (error) {
        if (await this.recoverEnded(error)) return;
        if (!this.disposed)
          this.failed(
            error instanceof RunRequestError && error.status === 409
              ? copy.runConflict
              : error instanceof Error && error.message === copy.runConflict
                ? copy.runConflict
                : copy.syncFailed
          );
      }
    };
    this.busy = operation().finally(() => {
      this.busy = undefined;
    });
    return this.busy;
  }
  async submit() {
    if (this.finishing) return;
    this.finishing = true;
    try {
      await this.flush();
      const response = await runRequest<PublicRun>('submit', {
        runId: this.run.runId,
        actions: this.actions,
      });
      this.end(response);
    } catch (error) {
      if (await this.recoverEnded(error)) return;
      if (!this.disposed) this.failed(copy.submitFailed);
    } finally {
      this.finishing = false;
    }
  }
  async abandon(onFailure = () => this.failed(copy.runRequestFailed)) {
    if (this.finishing) return;
    this.finishing = true;
    try {
      await this.busy;
      this.end(
        await runRequest<PublicRun>('abandon', { runId: this.run.runId })
      );
    } catch {
      if (!this.disposed) onFailure();
    } finally {
      this.finishing = false;
    }
  }
  private async recoverEnded(error: unknown): Promise<boolean> {
    if (!(error instanceof RunRequestError) || error.status !== 409)
      return false;
    try {
      const active = await runRequest<ActiveResponse>('active');
      if (
        active.run?.runId === this.run.runId &&
        active.run.status !== 'active'
      ) {
        this.end(active.run);
        return true;
      }
    } catch {
      /* Keep the original request retryable. */
    }
    return false;
  }
  private end(run: PublicRun) {
    this.run = run;
    if (run.status !== 'active')
      try {
        localStorage.removeItem(this.key);
      } catch {
        /* Optional cache. */
      }
    if (!this.disposed) this.changed(run);
  }
  dispose() {
    this.disposed = true;
  }
}
