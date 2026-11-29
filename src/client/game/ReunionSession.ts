import { decodeMaze } from '../../shared/challenge/dailyChallenge';
import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import { copy } from '../../shared/copy';
import type {
  PublicReunionAttempt,
  PublicReunionRound,
  ReunionDiscovery,
  ReunionStateResponse,
  ReunionSyncRequest,
  ReunionSyncResponse,
} from '../../shared/reunion/types';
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
import { RunClock } from './RunClock';
import {
  apiJsonRequest,
  RunRequestError,
  type ActiveSession,
} from './RunSession';

export function reunionRequest<T>(
  path: string,
  body?: unknown,
  clock?: RunClock
): Promise<T> {
  const url = path.startsWith('?')
    ? '/api/community/reunion' + path
    : path
      ? '/api/community/reunion/' + path
      : '/api/community/reunion';
  return apiJsonRequest<T>(url, body, clock);
}

export class ReunionSession implements ActiveSession {
  actions: RleAction[];
  readonly timed = true;
  private acknowledged: number;
  private count = 0;
  private pulses = 0;
  private readonly pulseCost: number;
  private pending: ReunionSyncRequest | undefined;
  private busy: Promise<void> | undefined;
  private idleTimer: number | undefined;
  private disposed = false;
  private finishing = false;
  private checkingTime = false;

  constructor(
    public attempt: PublicReunionAttempt,
    public round: PublicReunionRound,
    private onUpdate: (
      attempt: PublicReunionAttempt,
      round: PublicReunionRound,
      newlyDiscovered: ReunionDiscovery[]
    ) => void,
    private onError: (message: string) => void,
    private clock = new RunClock()
  ) {
    const maze = decodeMaze(round.maze);
    this.pulseCost = pulseReplayCost(maze);
    this.actions = structuredClone(attempt.actions);
    this.acknowledged = expand(attempt.actions).length;
    try {
      const cached = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        cached?.roundId === round.roundId &&
        (attempt.firstActionAtMs !== undefined ||
          validateActions(cached.actions).count === 1) &&
        isPrefix(expand(attempt.actions), expand(cached.actions))
      ) {
        replay(maze, cached.actions, { stopAtExit: false });
        this.actions = cached.actions;
      }
    } catch {
      /* Server checkpoints remain usable without local storage. */
    }
    const checked = validateActions(this.actions);
    this.count = checked.count;
    this.pulses = checked.pulses;
  }

  private get key() {
    return `pitch-dark:reunion:${this.attempt.attemptId}`;
  }

  get awaitingFirstCheckpoint(): boolean {
    return this.attempt.firstActionAtMs === undefined && this.count > 0;
  }

  remainingMs(): number {
    return this.attempt.firstActionAtMs === undefined
      ? gameplayRules(this.round.maze).challengeDurationMs
      : Math.max(0, this.attempt.expiresAtMs - this.clock.now());
  }

  private save() {
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({
          roundId: this.round.roundId,
          actions: this.actions,
        })
      );
    } catch {
      /* Optional cache. */
    }
  }

  canRecord = (action: Action): boolean => {
    if (
      this.attempt.status !== 'active' ||
      this.round.status !== 'active' ||
      this.finishing ||
      !this.remainingMs()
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
    if (!allowed) this.onError(copy.runLimit);
    return allowed;
  };

  record = (action: Action) => {
    this.count++;
    if (action.type === 'sonar') this.pulses++;
    appendAction(this.actions, action);
    this.save();
    window.clearTimeout(this.idleTimer);
    if (
      this.awaitingFirstCheckpoint ||
      action.type === 'sonar' ||
      this.count >= this.nextCheckpoint()
    ) {
      void this.flush(action.type === 'sonar');
    } else {
      this.idleTimer = window.setTimeout(() => {
        if (!this.disposed) void this.flush(true);
      }, gameConfig.reunionV1.idleFlushMs);
    }
  };

  private nextCheckpoint() {
    const batch = gameConfig.reunionV1.checkpointActions;
    return this.acknowledged + batch;
  }

  flush(force = false): Promise<void> {
    window.clearTimeout(this.idleTimer);
    if (this.busy)
      return force ? this.busy.then(() => this.flush(true)) : this.busy;
    const operation = async () => {
      try {
        let all = expand(this.actions);
        while (
          this.attempt.status === 'active' &&
          this.round.status === 'active' &&
          all.length > this.acknowledged &&
          (force ||
            this.awaitingFirstCheckpoint ||
            all.length >= this.nextCheckpoint())
        ) {
          const sliceEnd = this.awaitingFirstCheckpoint
            ? 1
            : force
              ? all.length
              : this.nextCheckpoint();
          this.pending ??= {
            attemptId: this.attempt.attemptId,
            sequence: this.attempt.sequence + 1,
            batchId: this.awaitingFirstCheckpoint
              ? 'first-' + this.attempt.attemptId
              : crypto.randomUUID(),
            actions: compress(all.slice(this.acknowledged, sliceEnd)),
          };
          const response = await reunionRequest<ReunionSyncResponse>(
            'sync',
            this.pending,
            this.clock
          );
          if (this.attempt.status !== 'active') return;
          const count = expand(response.attempt.actions).length;
          if (!isPrefix(expand(response.attempt.actions), expand(this.actions)))
            throw new Error(copy.runConflict);
          this.attempt = response.attempt;
          this.round = response.round;
          this.acknowledged = count;
          this.pending = undefined;
          all = expand(this.actions);
          if (!this.disposed) {
            this.onError('');
            if (this.attempt.status !== 'active') this.clearCache();
            this.onUpdate(
              response.attempt,
              response.round,
              response.newlyDiscovered
            );
          }
        }
      } catch (error) {
        if (await this.recoverEnded(error)) return;
        if (!this.disposed)
          this.onError(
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

  async checkTimeout(): Promise<boolean> {
    if (
      this.checkingTime ||
      this.disposed ||
      this.attempt.status !== 'active'
    )
      return false;
    this.checkingTime = true;
    try {
      const response = await reunionRequest<{
        attempt: PublicReunionAttempt;
        round: PublicReunionRound | null;
      }>(
        'timeout',
        { attemptId: this.attempt.attemptId, actions: this.actions },
        this.clock
      );
      if (response.round) this.round = response.round;
      if (response.attempt.status !== 'active') {
        this.end(response.attempt, this.round);
      } else if (!this.disposed) {
        this.onError('');
      }
      return response.attempt.status === 'active';
    } catch (error) {
      if (!(await this.recoverEnded(error)) && !this.disposed)
        this.onError(copy.clockFailed);
      return false;
    } finally {
      this.checkingTime = false;
    }
  }

  async abandon(): Promise<void> {
    if (this.finishing) return;
    this.finishing = true;
    try {
      await this.flush(true);
      if (this.attempt.status !== 'active') return;
      const response = await reunionRequest<{
        attempt: PublicReunionAttempt;
        round: PublicReunionRound | null;
      }>('abandon', { attemptId: this.attempt.attemptId }, this.clock);
      if (response.round) this.round = response.round;
      this.end(response.attempt, this.round);
    } catch (error) {
      if (!(await this.recoverEnded(error)) && !this.disposed)
        this.onError(copy.runRequestFailed);
    } finally {
      this.finishing = false;
    }
  }

  private async recoverEnded(error: unknown): Promise<boolean> {
    if (!(error instanceof RunRequestError) || error.status !== 409)
      return false;
    try {
      const state = await reunionRequest<ReunionStateResponse>(
        '',
        undefined,
        this.clock
      );
      if (
        state.round &&
        state.attempt &&
        state.attempt.attemptId === this.attempt.attemptId &&
        state.attempt.status !== 'active'
      ) {
        this.end(state.attempt, state.round);
        return true;
      }
      if (state.round && state.round.status === 'completed') {
        this.end(
          { ...this.attempt, status: 'completed' },
          state.round
        );
        return true;
      }
    } catch {
      /* Keep retryable. */
    }
    return false;
  }

  private clearCache() {
    try {
      localStorage.removeItem(this.key);
    } catch {
      /* Optional cache. */
    }
  }

  private end(attempt: PublicReunionAttempt, round: PublicReunionRound) {
    if (this.attempt.status !== 'active') return;
    this.attempt = attempt;
    this.round = round;
    this.clearCache();
    if (!this.disposed) this.onUpdate(attempt, round, []);
  }

  dispose() {
    this.disposed = true;
    window.clearTimeout(this.idleTimer);
  }
}
