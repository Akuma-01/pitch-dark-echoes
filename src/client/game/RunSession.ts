import {
  appendAction,
  compress,
  expand,
  isPrefix,
  validateActions,
  type Action,
  type RleAction,
} from '../../shared/runs/actions';
import { pulseReplayCost, replay } from '../../shared/runs/replay';
import { decodeMaze } from '../../shared/challenge/dailyChallenge';
import { gameplayRules, gameConfig } from '../../shared/config/gameConfig';
import { copy } from '../../shared/copy';
import type {
  ActiveResponse,
  PublicRun,
  SyncRequest,
} from '../../shared/runs/types';
import { RunClock } from './RunClock';
export class RunRequestError extends Error {
  constructor(readonly status: number) {
    super(status === 401 ? copy.signIn : copy.runRequestFailed);
  }
}

export interface ActiveSession {
  readonly timed: boolean;
  readonly actions: RleAction[];
  readonly awaitingFirstCheckpoint: boolean;
  canRecord(action: Action): boolean;
  record(action: Action): void;
  flush(force?: boolean): Promise<void>;
  remainingMs(): number;
  checkTimeout(): Promise<boolean>;
  abandon(): Promise<void>;
  submit?(): Promise<void>;
  dispose(): void;
}

export async function apiJsonRequest<T>(
  url: string,
  body?: unknown,
  clock?: RunClock
): Promise<T> {
  const abort = new AbortController();
  const timeout = setTimeout(
    () => abort.abort(),
    gameConfig.run.requestTimeoutMs
  );
  try {
    const response = await fetch(
      url,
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
    const data = (await response.json()) as T;
    const timestamp = Number(response.headers.get('X-Run-Time'));
    if (Number.isSafeInteger(timestamp) && timestamp > 0)
      clock?.synchronize(timestamp);
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function runRequest<T>(
  path: string,
  body?: unknown,
  clock?: RunClock
): Promise<T> {
  return apiJsonRequest<T>('/api/runs/' + path, body, clock);
}
export class RunSession {
  actions: RleAction[];
  private acknowledged: number;
  private count = 0;
  private pulses = 0;
  private readonly pulseCost: number;
  private pending: SyncRequest | undefined;
  private busy: Promise<void> | undefined;
  private disposed = false;
  private finishing = false;
  private checkingTime = false;
  constructor(
    public run: PublicRun,
    private changed: (run: PublicRun) => void,
    private failed: (message: string) => void,
    private clock = new RunClock()
  ) {
    this.pulseCost = pulseReplayCost(run.challenge.maze);
    this.actions = structuredClone(run.actions);
    this.acknowledged = expand(run.actions).length;
    try {
      const cached = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        cached?.challengeId === run.challenge.challenge.id &&
        (!this.timed ||
          run.firstActionAtMs !== undefined ||
          validateActions(cached.actions).count === 1) &&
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
  get timed(): boolean {
    return (this.run.challenge.maze.rulesVersion ?? 1) >= 3;
  }
  get awaitingFirstCheckpoint(): boolean {
    return (
      this.timed && this.run.firstActionAtMs === undefined && this.count > 0
    );
  }
  remainingMs(): number {
    return this.run.firstActionAtMs === undefined
      ? gameplayRules(this.run.challenge.maze).challengeDurationMs
      : Math.max(0, this.run.expiresAtMs - this.clock.now());
  }
  async checkTimeout(): Promise<boolean> {
    if (this.checkingTime || this.disposed || this.run.status !== 'active')
      return false;
    this.checkingTime = true;
    try {
      const response = await runRequest<PublicRun>(
        'timeout',
        {
          runId: this.run.runId,
          actions: this.actions,
        },
        this.clock
      );
      if (response.status !== 'active') this.end(response);
      else if (!this.disposed) this.failed('');
      return response.status === 'active';
    } catch (error) {
      if (!(await this.recoverEnded(error)) && !this.disposed)
        this.failed(copy.clockFailed);
      return false;
    } finally {
      this.checkingTime = false;
    }
  }
  async restoreTimeout(terminal = this.run): Promise<PublicRun> {
    if (
      terminal.firstActionAtMs === undefined ||
      terminal.status !== 'expired' ||
      this.count <= validateActions(terminal.actions).count
    )
      return terminal;
    return runRequest<PublicRun>(
      'timeout',
      { runId: this.run.runId, actions: this.actions },
      this.clock
    );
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
    if (
      this.run.status !== 'active' ||
      this.finishing ||
      (this.timed && !this.remainingMs())
    )
      return false;
    if (this.awaitingFirstCheckpoint) return false;
    const last = this.actions.at(-1);
    const merged =
      action.type === 'move' &&
      last?.type === 'move' &&
      last.direction === action.direction &&
      last.steps < gameConfig.run.maxRleSteps;
    const allowed =
      this.count < gameConfig.run.maxActions &&
      this.count +
        1 +
        (this.pulses + Number(action.type === 'sonar')) * this.pulseCost <=
        gameConfig.run.maxReplayOperations &&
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
    if (this.awaitingFirstCheckpoint || this.count >= this.nextCheckpoint())
      void this.flush();
  };
  private nextCheckpoint() {
    const batch = gameConfig.run.checkpointActions;
    return (Math.floor(this.acknowledged / batch) + 1) * batch;
  }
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
            this.awaitingFirstCheckpoint ||
            all.length >= this.nextCheckpoint())
        ) {
          this.pending ??= {
            runId: this.run.runId,
            sequence: this.run.sequence + 1,
            batchId: this.awaitingFirstCheckpoint
              ? 'first-' + this.run.runId
              : crypto.randomUUID(),
            actions: compress(
              all.slice(
                this.acknowledged,
                this.awaitingFirstCheckpoint ? 1 : this.nextCheckpoint()
              )
            ),
          };
          const response = await runRequest<PublicRun>(
            'sync',
            this.pending,
            this.clock
          );
          if (this.run.status !== 'active') return;
          const count = expand(response.actions).length;
          if (!isPrefix(expand(response.actions), expand(this.actions)))
            throw new Error(copy.runConflict);
          if (response.status !== 'active') {
            this.end(await this.restoreTimeout(response));
            return;
          }
          this.run = response;
          this.acknowledged = count;
          this.pending = undefined;
          all = expand(this.actions);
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
      if (this.awaitingFirstCheckpoint) await this.flush(true);
      if (this.awaitingFirstCheckpoint) throw new Error(copy.syncFailed);
      if (this.timed) await this.busy;
      else await this.flush();
      if (this.run.status !== 'active') return;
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
        this.end(await this.restoreTimeout(active.run));
        return true;
      }
    } catch {
      /* Keep the original request retryable. */
    }
    return false;
  }
  private end(run: PublicRun) {
    if (this.run.status !== 'active') return;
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
