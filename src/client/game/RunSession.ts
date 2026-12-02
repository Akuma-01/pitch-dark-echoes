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
  VerificationReasonCode,
  VerificationStatus,
} from '../../shared/runs/types';
import { RunClock } from './RunClock';
export class RunRequestError extends Error {
  constructor(
    readonly status: number,
    readonly reasonCode?: VerificationReasonCode,
    readonly serverMessage?: string
  ) {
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
    if (!response.ok) {
      let reasonCode: VerificationReasonCode | undefined;
      let serverMessage: string | undefined;
      try {
        const parsed = (await response.json()) as {
          reasonCode?: VerificationReasonCode;
          code?: VerificationReasonCode;
          error?: string;
        };
        reasonCode = parsed?.reasonCode ?? parsed?.code;
        serverMessage =
          typeof parsed?.error === 'string' ? parsed.error : undefined;
      } catch {
        /* Keep status-based classification when response body is non-JSON. */
      }
      throw new RunRequestError(response.status, reasonCode, serverMessage);
    }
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
  private activeSubmit: Promise<void> | undefined;
  private checkingTime = false;
  private verificationListeners = new Set<() => void>();
  public verification: VerificationStatus | undefined;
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
    try {
      const pending = JSON.parse(
        localStorage.getItem(this.pendingKey) ?? 'null'
      );
      if (
        pending?.challengeId === run.challenge.challenge.id &&
        Array.isArray(pending.actions) &&
        isPrefix(expand(this.actions), expand(pending.actions))
      ) {
        const replayed = replay(decodeMaze(run.challenge.maze), pending.actions);
        this.actions = pending.actions;
        if (replayed.completed) {
          this.verification = {
            state: 'pending',
            reasonCode: pending.reasonCode ?? 'NETWORK_ERROR',
            message: pending.message ?? copy.verificationPending,
          };
        }
      }
    } catch {
      /* In-memory completed actions still support retrying in this session. */
    }
    const checked = validateActions(this.actions);
    this.count = checked.count;
    this.pulses = checked.pulses;
  }
  subscribeVerification = (listener: () => void): (() => void) => {
    this.verificationListeners.add(listener);
    return () => {
      this.verificationListeners.delete(listener);
    };
  };
  getVerification = (): VerificationStatus | undefined => this.verification;
  private setVerification(status: VerificationStatus) {
    this.verification = status;
    this.verificationListeners.forEach((listener) => listener());
  }
  private get pendingKey() {
    return `pitch-dark:pending-submit:${this.run.runId}`;
  }
  private savePending(status?: VerificationStatus) {
    try {
      localStorage.setItem(
        this.pendingKey,
        JSON.stringify({
          challengeId: this.run.challenge.challenge.id,
          actions: this.actions,
          reasonCode: status?.reasonCode,
          message: status?.message,
        })
      );
    } catch {
      /* Keep completed actions in memory when localStorage is blocked. */
    }
  }
  private clearPending() {
    try {
      localStorage.removeItem(this.pendingKey);
    } catch {
      /* Optional cache. */
    }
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
  submit(): Promise<void> {
    if (this.activeSubmit) return this.activeSubmit;
    if (this.finishing) return Promise.resolve();
    this.finishing = true;
    const isRetry = this.verification?.state === 'pending';
    this.setVerification({
      state: 'submitting',
      ...(isRetry ? { retried: true, message: copy.verifying } : {}),
    });
    this.savePending();
    const task = (async () => {
      try {
        if (this.awaitingFirstCheckpoint) await this.flush(true);
        if (this.awaitingFirstCheckpoint) {
          throw new RunRequestError(503, 'SERVER_UNAVAILABLE', copy.syncFailed);
        }
        if (this.timed) await this.busy;
        else await this.flush();
        if (this.run.status !== 'active') return;
        const response = await runRequest<PublicRun>('submit', {
          runId: this.run.runId,
          actions: this.actions,
        });
        if (response.status === 'verified') {
          this.setVerification({
            state:
              response.verificationState === 'already_recorded'
                ? 'already_recorded'
                : 'verified',
            reasonCode: response.reasonCode ?? 'OK',
            message: copy.verificationVerified,
          });
          this.clearPending();
        } else if (response.status === 'rejected') {
          this.setVerification({
            state: 'rejected',
            reasonCode: response.reasonCode ?? 'REPLAY_MISMATCH',
            message: response.reason ?? copy.verificationRejected,
          });
          this.clearPending();
        } else {
          this.clearPending();
        }
        this.end(response);
      } catch (error) {
        if (await this.recoverEnded(error)) return;
        const status = this.classifySubmitError(error);
        if (status.state === 'rejected') {
          this.setVerification(status);
          this.clearPending();
          this.end({
            ...this.run,
            status: 'rejected',
            ...(status.reasonCode ? { reasonCode: status.reasonCode } : {}),
            ...(status.message ? { reason: status.message } : {}),
          });
          return;
        }
        this.savePending(status);
        this.setVerification(status);
        if (!this.disposed) this.failed(status.message ?? copy.submitFailed);
      } finally {
        this.finishing = false;
        this.activeSubmit = undefined;
      }
    })();
    this.activeSubmit = task;
    return task;
  }
  private classifySubmitError(error: unknown): VerificationStatus {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        state: 'pending',
        reasonCode: 'REQUEST_TIMEOUT',
        message: copy.verificationPendingTimeout,
      };
    }
    if (error instanceof RunRequestError) {
      if (error.status === 401) {
        return {
          state: 'pending',
          reasonCode: 'AUTH_REQUIRED',
          message: copy.verificationPendingAuth,
        };
      }
      if ([400, 404, 413, 422].includes(error.status)) {
        return {
          state: 'rejected',
          reasonCode:
            error.reasonCode ??
            (error.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_ACTIONS'),
          message: error.serverMessage ?? copy.verificationRejected,
        };
      }
      return {
        state: 'pending',
        reasonCode: error.reasonCode ?? 'SERVER_UNAVAILABLE',
        message: copy.verificationPendingServer,
      };
    }
    return {
      state: 'pending',
      reasonCode: 'NETWORK_ERROR',
      message: copy.verificationPendingNetwork,
    };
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
        const resolved = await this.restoreTimeout(active.run);
        if (resolved.status === 'verified') {
          this.setVerification({
            state: 'already_recorded',
            reasonCode: 'ALREADY_RECORDED',
            message: copy.verificationVerified,
          });
          this.clearPending();
        } else if (resolved.status === 'rejected') {
          this.setVerification({
            state: 'rejected',
            reasonCode: resolved.reasonCode ?? 'REPLAY_MISMATCH',
            message: resolved.reason ?? copy.verificationRejected,
          });
          this.clearPending();
        }
        this.end(resolved);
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
