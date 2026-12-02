import { layoutHash } from '../challenge/generateChallenge';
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
  VerificationReasonCode,
} from '../../shared/runs/types';
import { gameplayRules, gameConfig } from '../../shared/config/gameConfig';
import type { Direction } from '../../shared/types/maze';
import type { RunStore, StoredRun, UserRuns } from './runStore';

export type RunStartStage = 'challenge.resolve' | 'run.persist';

export class RunError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 404 | 409 | 413 | 422 = 400,
    readonly code?: VerificationReasonCode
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
function sameActions(saved: unknown, incoming: unknown): boolean {
  try {
    const a = expand(saved);
    const b = expand(incoming);
    return (
      a.length === b.length &&
      a.every(
        (item, index) =>
          item.type === b[index]!.type &&
          (item.type === 'sonar' ||
            item.direction === (b[index] as { direction: Direction }).direction)
      )
    );
  } catch {
    return false;
  }
}
function publicRun(run: StoredRun): PublicRun {
  const {
    runId,
    mode,
    status,
    verificationState,
    startedAtMs,
    expiresAtMs,
    sequence,
    actions,
    challenge,
    result,
    reason,
    reasonCode,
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
    ...(verificationState ? { verificationState } : {}),
    ...(result ? { result } : {}),
    ...(reason ? { reason } : {}),
    ...(reasonCode ? { reasonCode } : {}),
  };
}
function finish(
  state: UserRuns,
  run: StoredRun,
  status: StoredRun['status'],
  reason?: string,
  reasonCode?: VerificationReasonCode
) {
  run.status = status;
  run.reason = reason;
  if (status === 'verified') run.verificationState = 'verified';
  else if (status === 'rejected' || status === 'expired')
    run.verificationState = 'rejected';
  else delete run.verificationState;
  if (reasonCode) run.reasonCode = reasonCode;
  else delete run.reasonCode;
  if (run.mode === 'ranked')
    state.ranked[run.challenge.challenge.id] = {
      runId: run.runId,
      status,
      ...(run.result ? { result: run.result } : {}),
    };
}
function expire(state: UserRuns, now: number) {
  if (state.current?.status === 'active' && now >= state.current.expiresAtMs)
    finish(state, state.current, 'expired', 'Run expired.', 'RUN_EXPIRED');
}
function owned(state: UserRuns, userId: string, id: string): StoredRun {
  const r = state.current;
  if (!r || r.runId !== id || r.userId !== userId)
    throw new RunError('Run not found.', 404, 'RUN_NOT_FOUND');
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
    expectedDailyId?: string
  ): Promise<PublicRun> {
    reportStage?.('challenge.resolve');
    const challenge = await this.daily(),
      now = this.now();
    reportStage?.('run.persist');
    return this.store.change(user, (state) => {
      expire(state, now);
      if (state.current?.startRequestId === requestId) {
        if (state.current.mode !== mode)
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
        challenge,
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
        return {
          ...timedOutResult(run, value),
          verificationState: 'rejected',
          reasonCode: 'RUN_EXPIRED',
        };
      const hash = digest(value ?? null);
      if (
        run.status === 'verified' &&
        (run.submissionDigest === hash || sameActions(run.actions, value))
      ) {
        return {
          ...publicRun(run),
          verificationState: 'already_recorded',
          reasonCode: 'ALREADY_RECORDED',
        };
      }
      if (
        run.status === 'rejected' &&
        (run.submissionDigest === hash || sameActions(run.actions, value))
      ) {
        return {
          ...publicRun(run),
          verificationState: 'rejected',
          reasonCode: run.reasonCode ?? 'REPLAY_MISMATCH',
        };
      }
      if (run.status !== 'active')
        throw new RunError('Run has ended.', 409, 'RUN_CONFLICT');
      if (
        (run.challenge.maze.rulesVersion ?? 1) >= 3 &&
        run.firstActionAtMs === undefined
      )
        throw new RunError(
          'First action has not been recorded.',
          409,
          'RUN_CONFLICT'
        );
      const origin = run.firstActionAtMs ?? run.startedAtMs;
      const maze = runMaze(run);
      try {
        const { actions } = validateActions(value);
        if (!isPrefix(expand(run.actions), expand(actions)))
          throw new ActionError(
            'Submission rewrites a checkpoint.',
            'REPLAY_MISMATCH'
          );
        const verified = replay(maze, actions);
        if (!verified.completed)
          throw new ActionError('Exit not reached.', 'NOT_COMPLETED');
        if (run.mode === 'ranked' && !verified.sonarPulses)
          throw new ActionError(
            'Ranked completion requires an echo.',
            'NO_SONAR'
          );
        if (verified.minimumTimeMs > now - origin)
          throw new ActionError('Completion was too fast.', 'TOO_FAST');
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
        finish(state, run, 'verified', undefined, 'OK');
        run.submissionDigest = hash;
        return {
          ...publicRun(run),
          verificationState: 'verified',
          reasonCode: 'OK',
        };
      } catch (error) {
        if (!(error instanceof ActionError)) throw error;
        console.error('Run submission rejected', {
          operation: 'submit',
          userId: user,
          runId: id,
          reasonCode: error.code,
          message: error.message,
        });
        finish(state, run, 'rejected', error.message, error.code);
        run.submissionDigest = hash;
        return {
          ...publicRun(run),
          verificationState: 'rejected',
          reasonCode: error.code,
        };
      }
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
