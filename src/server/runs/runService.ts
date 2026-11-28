import { generatePractice, layoutHash } from '../challenge/generateChallenge';
import { createHash, randomUUID } from 'node:crypto';
import {
  decodeMaze,
  utcChallengeDate,
  type ChallengeResponse,
} from '../../shared/challenge/dailyChallenge';
import {
  ActionError,
  compress,
  expand,
  isPrefix,
  validateActions,
} from '../../shared/runs/actions';
import { replay } from '../../shared/runs/replay';
import type {
  ActiveResponse,
  PublicRun,
  RunMode,
  SyncRequest,
} from '../../shared/runs/types';
import {
  gameplayRules,
  gameConfig,
  type Difficulty,
} from '../../shared/config/gameConfig';
import type { RunStore, StoredRun, UserRuns } from './runStore';

export type RunStartStage = 'challenge.resolve' | 'run.persist';

export class RunError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 404 | 409 | 413 | 422 = 400
  ) {
    super(message);
  }
}
function runMaze(run: StoredRun) {
  const maze = decodeMaze(run.challenge.maze),
    metadata = run.challenge.challenge;
  if (
    maze.challengeId !== metadata.id ||
    maze.generatorVersion !== metadata.generatorVersion ||
    maze.difficulty !== metadata.difficulty ||
    maze.width !== metadata.width ||
    maze.height !== metadata.height ||
    layoutHash(maze) !== metadata.layoutHash
  )
    throw new Error('Stored run challenge mismatch.');
  return maze;
}
function timedOutResult(run: StoredRun, value: unknown): PublicRun {
  // A late tail can supply personal DNF statistics only. An earlier /active
  // may already have observed expiry. No path here creates a verified result.
  if (!run.timeoutRecorded && run.firstActionAtMs !== undefined) {
    try {
      const { actions } = validateActions(value);
      if (
        isPrefix(expand(run.actions), expand(actions)) &&
        replay(runMaze(run), actions).minimumTimeMs <=
          gameplayRules(run.challenge.maze).challengeDurationMs
      ) {
        run.actions = actions;
        run.timeoutRecorded = true;
      }
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
    }
  }
  return publicRun(run);
}
function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function publicRun(run: StoredRun): PublicRun {
  const {
    runId,
    mode,
    status,
    startedAtMs,
    expiresAtMs,
    sequence,
    actions,
    challenge,
    result,
    reason,
  } = run;
  return {
    ...{
      runId,
      mode,
      status,
      startedAtMs,
      expiresAtMs,
      sequence,
      actions,
      challenge,
    },
    ...(run.firstActionAtMs === undefined
      ? {}
      : { firstActionAtMs: run.firstActionAtMs }),
    ...(result ? { result } : {}),
    ...(reason ? { reason } : {}),
  };
}
function finish(
  state: UserRuns,
  run: StoredRun,
  status: StoredRun['status'],
  reason?: string
) {
  run.status = status;
  run.reason = reason;
  if (run.mode === 'ranked')
    state.ranked[run.challenge.challenge.id] = {
      runId: run.runId,
      status,
      ...(run.result ? { result: run.result } : {}),
    };
}
function expire(state: UserRuns, now: number) {
  if (state.current?.status === 'active' && now >= state.current.expiresAtMs)
    finish(state, state.current, 'expired', 'Run expired.');
}
function owned(state: UserRuns, userId: string, id: string): StoredRun {
  const r = state.current;
  if (!r || r.runId !== id || r.userId !== userId)
    throw new RunError('Run not found.', 404);
  return r;
}
export class RunService {
  constructor(
    private store: RunStore,
    private daily: () => Promise<ChallengeResponse>,
    private now: () => number = Date.now,
    private uuid: () => string = randomUUID
  ) {}
  async active(user: string): Promise<ActiveResponse> {
    const now = this.now();
    return this.store.change(user, (state) => {
      expire(state, now);
      const date = utcChallengeDate(new Date(now));
      const rankedAvailable = !Object.keys(state.ranked).some((id) =>
        id.startsWith(date + ':')
      );
      return {
        run: state.current ? publicRun(state.current) : null,
        rankedAvailable,
      };
    });
  }
  async start(
    user: string,
    mode: RunMode,
    requestId: string,
    reportStage?: (stage: RunStartStage) => void,
    practiceDifficulty?: Difficulty,
    expectedDailyId?: string
  ): Promise<PublicRun> {
    reportStage?.('challenge.resolve');
    if (mode === 'ranked' && practiceDifficulty !== undefined)
      throw new RunError(
        'Ranked difficulty is assigned by the daily challenge.'
      );
    const challenge = await this.daily(),
      now = this.now();
    reportStage?.('run.persist');
    return this.store.change(user, (state) => {
      expire(state, now);
      if (state.current?.startRequestId === requestId) {
        if (
          state.current.mode !== mode ||
          state.current.practiceDifficulty !== practiceDifficulty
        )
          throw new RunError('Start identifier was reused.', 409);
        return publicRun(state.current);
      }
      if (
        expectedDailyId !== undefined &&
        expectedDailyId !== challenge.challenge.id
      )
        throw new RunError('The daily challenge has changed.', 409);
      if (state.current?.status === 'active')
        throw new RunError('Resume or end the active run first.', 409);
      const previous = state.ranked[challenge.challenge.id];
      if (mode === 'ranked' && previous)
        throw new RunError('Ranked attempt already used.', 409);
      if (mode === 'practice' && (!previous || previous.status === 'active'))
        throw new RunError('Finish the ranked attempt before practice.', 409);
      const run: StoredRun = {
        userId: user,
        runId: this.uuid(),
        startRequestId: requestId,
        mode,
        status: 'active',
        startedAtMs: now,
        expiresAtMs: now + gameConfig.run.maxDurationMs,
        sequence: 0,
        actions: [],
        ...(practiceDifficulty ? { practiceDifficulty } : {}),
        challenge: practiceDifficulty
          ? generatePractice(challenge, practiceDifficulty)
          : challenge,
        receipts: [],
      };
      state.current = run;
      if (mode === 'ranked') finish(state, run, 'active');
      return publicRun(run);
    });
  }
  async sync(user: string, request: SyncRequest): Promise<PublicRun> {
    const checked = validateActions(request.actions);
    if (!checked.count) throw new RunError('Empty checkpoint.');
    const hash = digest([request.sequence, checked.actions]),
      now = this.now();
    return this.store.change(user, (state) => {
      expire(state, now);
      const run = owned(state, user, request.runId);
      const prior = run.receipts.find(
        (r) => r.batchId === request.batchId || r.sequence === request.sequence
      );
      if (prior) {
        if (
          prior.batchId === request.batchId &&
          prior.sequence === request.sequence &&
          prior.digest === hash
        )
          return publicRun(run);
        throw new RunError('Checkpoint conflict.', 409);
      }
      if (run.status !== 'active') throw new RunError('Run has ended.', 409);
      if (
        request.sequence !== run.sequence + 1 ||
        run.receipts.length >= gameConfig.run.maxBatches
      )
        throw new RunError('Checkpoint sequence rejected.', 409);
      const firstTimedAction =
        (run.challenge.maze.rulesVersion ?? 1) >= 3 &&
        run.firstActionAtMs === undefined;
      if (firstTimedAction && checked.count !== 1)
        throw new RunError('Checkpoint the first action separately.', 409);
      const actions = compress([
        ...expand(run.actions),
        ...expand(checked.actions),
      ]);
      const verified = replay(runMaze(run), actions);
      if (firstTimedAction) {
        run.firstActionAtMs = now;
        run.expiresAtMs =
          now + gameplayRules(run.challenge.maze).challengeDurationMs;
      }
      if (
        verified.minimumTimeMs >
        now - (run.firstActionAtMs ?? run.startedAtMs)
      )
        throw new RunError('Checkpoint arrived too soon.', 422);
      run.actions = actions;
      run.sequence = request.sequence;
      run.receipts.push({
        sequence: request.sequence,
        batchId: request.batchId,
        digest: hash,
      });
      return publicRun(run);
    });
  }
  async submit(user: string, id: string, value: unknown): Promise<PublicRun> {
    const now = this.now();
    return this.store.change(user, (state) => {
      expire(state, now);
      const run = owned(state, user, id);
      if (run.status === 'expired' && run.firstActionAtMs !== undefined)
        return timedOutResult(run, value);
      const hash = digest(value ?? null);
      if (run.submissionDigest === hash && run.status !== 'active')
        return publicRun(run);
      if (run.status !== 'active') throw new RunError('Run has ended.', 409);
      if (
        (run.challenge.maze.rulesVersion ?? 1) >= 3 &&
        run.firstActionAtMs === undefined
      )
        throw new RunError('First action has not been recorded.', 409);
      const origin = run.firstActionAtMs ?? run.startedAtMs;
      const maze = runMaze(run);
      try {
        const { actions } = validateActions(value);
        if (!isPrefix(expand(run.actions), expand(actions)))
          throw new ActionError('Submission rewrites a checkpoint.');
        const verified = replay(maze, actions);
        if (!verified.completed) throw new ActionError('Exit not reached.');
        if (run.mode === 'ranked' && !verified.sonarPulses)
          throw new ActionError('Ranked completion requires an echo.');
        if (verified.minimumTimeMs > now - origin)
          throw new ActionError('Completion was too fast.');
        run.actions = actions;
        run.result = {
          userId: user,
          challengeId: run.challenge.challenge.id,
          ...(maze.difficulty ? { difficulty: maze.difficulty } : {}),
          sonarPulses: verified.sonarPulses,
          collisions: verified.collisions,
          effectiveEchoCost: verified.effectiveEchoCost,
          completionTimeMs: now - origin,
          completedAtMs: now,
          imprintedWallIds: verified.imprintedWallIds,
          walkedCellIds: verified.walkedCellIds,
        };
        finish(state, run, 'verified');
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        finish(state, run, 'rejected', error.message);
      }
      run.submissionDigest = hash;
      return publicRun(run);
    });
  }
  async timeout(user: string, id: string, value: unknown): Promise<PublicRun> {
    const now = this.now();
    return this.store.change(user, (state) => {
      const run = owned(state, user, id);
      expire(state, now);
      return run.status === 'expired'
        ? timedOutResult(run, value)
        : publicRun(run);
    });
  }
  async abandon(user: string, id: string): Promise<PublicRun> {
    const now = this.now();
    return this.store.change(user, (state) => {
      expire(state, now);
      const run = owned(state, user, id);
      if (run.status === 'active')
        finish(state, run, 'rejected', 'Attempt ended without a result.');
      return publicRun(run);
    });
  }
}
