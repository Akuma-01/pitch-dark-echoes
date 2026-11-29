import { createHash, createHmac, randomUUID } from 'node:crypto';
import {
  decodeMaze,
  serializeMaze,
  type SerializedMaze,
} from '../../shared/challenge/dailyChallenge';
import { generateReunionMaze } from '../../shared/challenge/generateMaze';
import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import { cellId } from '../../shared/maze/mazeIds';
import { familyMemberIds, type FamilyMemberId } from '../../shared/reunion/family';
import type {
  PublicReunionAttempt,
  PublicReunionRound,
  ReunionAttemptStatus,
  ReunionDiscovery,
  ReunionRoundStatus,
  ReunionStateResponse,
  ReunionSummary,
  ReunionSyncRequest,
  ReunionSyncResponse,
} from '../../shared/reunion/types';
import {
  ActionError,
  compress,
  expand,
  isPrefix,
  validateActions,
  type RleAction,
} from '../../shared/runs/actions';
import { replay } from '../../shared/runs/replay';
import type { CellPosition } from '../../shared/types/maze';
import { layoutHash, requireSeedSecret } from '../challenge/generateChallenge';
import {
  emptyIndex,
  indexKey,
  migrateIndex,
  read,
  reunionKey,
  tryUnlockReunion,
  userKey,
  type Index,
} from '../community/community';
import { RunError } from '../runs/runService';
import type { RedisRuns, UserRuns } from '../runs/runStore';

export type StoredReunionRound = {
  roundId: string;
  roundNumber: number;
  rulesetVersion: number;
  seed: number;
  maze: SerializedMaze;
  layoutHash: string;
  targets: Record<FamilyMemberId, CellPosition>;
  status: ReunionRoundStatus;
  unlockedAtMs: number;
  completedAtMs?: number;
  discoveries: Partial<Record<FamilyMemberId, ReunionDiscovery>>;
  explorers: string[];
  walls: Record<string, number>;
  cells: Record<string, number>;
  updatedAtMs: number;
};

export type StoredReunionAttempt = {
  attemptId: string;
  userId: string;
  roundId: string;
  startRequestId: string;
  status: ReunionAttemptStatus;
  startedAtMs: number;
  expiresAtMs: number;
  firstActionAtMs?: number;
  sequence: number;
  actions: RleAction[];
  receipts: {
    sequence: number;
    batchId: string;
    digest: string;
    discovered: FamilyMemberId[];
  }[];
  discoveredByPlayer: FamilyMemberId[];
  recordedWalls: string[];
  recordedCells: string[];
  sonarPulses: number;
  collisions: number;
  steps: number;
  reason?: string;
  timeoutRecorded?: true;
};

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function summarizeRound(round: StoredReunionRound): ReunionSummary {
  const totalCells = Math.max(1, round.maze.width * round.maze.height);
  const discoveredCells = Object.keys(round.cells).length;
  return {
    roundId: round.roundId,
    roundNumber: round.roundNumber,
    status: round.status,
    familyFound: familyMemberIds.filter((id) => Boolean(round.discoveries[id]))
      .length,
    totalMembers: familyMemberIds.length,
    explorersCount: round.explorers.length,
    mazeDiscoveredPercent: Math.min(
      100,
      Math.round((discoveredCells * 100) / totalCells)
    ),
    unlockedAtMs: round.unlockedAtMs,
    ...(round.completedAtMs === undefined
      ? {}
      : { completedAtMs: round.completedAtMs }),
  };
}

export function publicRound(round: StoredReunionRound): PublicReunionRound {
  return {
    ...summarizeRound(round),
    rulesetVersion: round.rulesetVersion,
    width: round.maze.width,
    height: round.maze.height,
    maze: round.maze,
    discoveries: round.discoveries,
    walls: round.walls,
    cells: round.cells,
    updatedAtMs: round.updatedAtMs,
  };
}

function publicAttempt(attempt: StoredReunionAttempt): PublicReunionAttempt {
  return {
    attemptId: attempt.attemptId,
    roundId: attempt.roundId,
    status: attempt.status,
    startedAtMs: attempt.startedAtMs,
    expiresAtMs: attempt.expiresAtMs,
    ...(attempt.firstActionAtMs === undefined
      ? {}
      : { firstActionAtMs: attempt.firstActionAtMs }),
    sequence: attempt.sequence,
    actions: attempt.actions,
    discoveredByPlayer: attempt.discoveredByPlayer,
    sonarPulses: attempt.sonarPulses,
    collisions: attempt.collisions,
    steps: attempt.steps,
    ...(attempt.reason ? { reason: attempt.reason } : {}),
  };
}

export function generateReunionRound(
  roundId: string,
  roundNumber: number,
  unlockedAtMs: number,
  secret: string
): StoredReunionRound {
  const key = requireSeedSecret(secret);
  for (let retry = 0; retry < gameConfig.reunionV1.maxGenerationAttempts; retry++) {
    const seed = createHmac('sha256', key)
      .update(`pitch-dark:reunion:${roundId}:retry:${retry}`)
      .digest()
      .readUInt32BE(0);
    try {
      const { maze, targets } = generateReunionMaze(seed, roundId);
      return {
        roundId,
        roundNumber,
        rulesetVersion: 1,
        seed,
        maze: serializeMaze(maze),
        layoutHash: layoutHash(maze),
        targets,
        status: 'active',
        unlockedAtMs,
        discoveries: {},
        explorers: [],
        walls: {},
        cells: {},
        updatedAtMs: unlockedAtMs,
      };
    } catch (error) {
      if (retry === gameConfig.reunionV1.maxGenerationAttempts - 1) throw error;
    }
  }
  throw new Error('Reunion maze generation exhausted its retry budget.');
}

function roundMaze(round: StoredReunionRound) {
  const maze = decodeMaze(round.maze);
  if (
    maze.challengeId !== round.roundId ||
    maze.rulesVersion !== 5 ||
    layoutHash(maze) !== round.layoutHash
  )
    throw new Error('Stored reunion round integrity failure.');
  return maze;
}

function expireAttempt(
  attempt: StoredReunionAttempt | undefined,
  round: StoredReunionRound | null,
  now: number
): boolean {
  if (!attempt || attempt.status !== 'active') return false;
  if (round && round.roundId === attempt.roundId && round.status === 'completed') {
    attempt.status = 'completed';
    attempt.reason = 'The family is already reunited.';
    return true;
  }
  if (now >= attempt.expiresAtMs) {
    attempt.status = 'expired';
    attempt.reason = 'Attempt expired.';
    return true;
  }
  return false;
}

function timedOutReunionStats(
  attempt: StoredReunionAttempt,
  round: StoredReunionRound | null,
  value: unknown
): boolean {
  if (
    attempt.timeoutRecorded ||
    attempt.firstActionAtMs === undefined ||
    !round ||
    round.roundId !== attempt.roundId
  )
    return false;
  try {
    const { actions } = validateActions(value);
    const maze = roundMaze(round);
    if (isPrefix(expand(attempt.actions), expand(actions))) {
      const verified = replay(maze, actions, { stopAtExit: false });
      if (verified.minimumTimeMs <= gameplayRules(maze).challengeDurationMs) {
        attempt.actions = actions;
        attempt.sonarPulses = verified.sonarPulses;
        attempt.collisions = verified.collisions;
        attempt.steps = verified.steps;
        attempt.timeoutRecorded = true;
        return true;
      }
    }
  } catch (error) {
    if (!(error instanceof ActionError)) throw error;
  }
  return false;
}

export class ReunionService {
  constructor(
    private redis: RedisRuns,
    private getSecret: () => Promise<unknown>,
    private now: () => number = Date.now,
    private uuid: () => string = randomUUID
  ) {}

  private async runTx<T>(
    primaryKey: string,
    extraKeys: string[],
    operation: (
      txGet: (k: string) => Promise<string | undefined>
    ) => Promise<{ writes: Record<string, string>; result: T; throwAfter?: Error }>
  ): Promise<T> {
    const maxAttempts = 6;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const tx = await this.redis.watch(primaryKey);
      let queued = false,
        executed = false;
      try {
        if (extraKeys.length) await tx.watch(...extraKeys);
        const { writes, result, throwAfter } = await operation((k) =>
          this.redis.get(k)
        );
        const entries = Object.entries(writes);
        if (!entries.length) {
          if (throwAfter) throw throwAfter;
          return result;
        }
        await tx.multi();
        queued = true;
        if (entries.length === 1) await tx.set(entries[0]![0], entries[0]![1]);
        else await tx.mSet(writes);
        const replies = await tx.exec();
        executed = true;
        if (replies.length !== 1 || replies[0] !== 'OK') continue;
        if (throwAfter) throw throwAfter;
        return result;
      } finally {
        if (queued && !executed) await tx.discard().catch(() => undefined);
        await tx.unwatch().catch(() => undefined);
      }
    }
    throw new RunError('Reunion transaction conflict; retry request.', 409);
  }

  private async ensureRound(
    roundId: string,
    roundNumber: number,
    unlockedAtMs: number
  ): Promise<StoredReunionRound> {
    const key = reunionKey(roundId);
    const existing = await read<StoredReunionRound | undefined>(
      this.redis,
      key,
      undefined
    );
    if (existing) return existing;
    const candidate = generateReunionRound(
      roundId,
      roundNumber,
      unlockedAtMs,
      requireSeedSecret(await this.getSecret())
    );
    return this.runTx(key, [], async (get) => {
      const raw = await get(key);
      if (raw) {
        return { writes: {}, result: JSON.parse(raw) as StoredReunionRound };
      }
      return {
        writes: { [key]: JSON.stringify(candidate) },
        result: candidate,
      };
    });
  }

  async getState(
    userId?: string,
    requestedRoundId?: string
  ): Promise<ReunionStateResponse> {
    const now = this.now();
    const index = migrateIndex(
      await read(this.redis, indexKey, emptyIndex()),
      now
    );
    const targetRoundId =
      requestedRoundId ?? index.activeReunionId ?? index.lastCompletedReunionId;
    if (!targetRoundId) {
      return {
        unlocked: false,
        round: null,
        attempt: null,
        points: index.points ?? 0,
        target: gameConfig.community.reunionTarget,
        completedReunions: index.completedReunions ?? 0,
      };
    }
    let round = await read<StoredReunionRound | undefined>(
      this.redis,
      reunionKey(targetRoundId),
      undefined
    );
    if (!round && targetRoundId === index.activeReunionId) {
      round = await this.ensureRound(
        targetRoundId,
        index.reunionRound ?? 1,
        index.activeReunionUnlockedAtMs ?? now
      );
    }
    if (!round) {
      return {
        unlocked: Boolean(index.activeReunionId),
        round: null,
        attempt: null,
        points: index.points ?? 0,
        target: gameConfig.community.reunionTarget,
        completedReunions: index.completedReunions ?? 0,
      };
    }

    let attempt: PublicReunionAttempt | null = null;
    if (userId) {
      const uKey = userKey(userId);
      attempt = await this.runTx(uKey, [], async (get) => {
        const raw = await get(uKey);
        const state: UserRuns = raw ? JSON.parse(raw) : { ranked: {} };
        const current = state.reunionAttempt;
        if (!current || current.roundId !== round.roundId) {
          return { writes: {}, result: null };
        }
        const changed = expireAttempt(current, round, now);
        return {
          writes: changed ? { [uKey]: JSON.stringify(state) } : {},
          result: publicAttempt(current),
        };
      });
    }

    return {
      unlocked: Boolean(index.activeReunionId),
      round: publicRound(round),
      attempt,
      points: index.points ?? 0,
      target: gameConfig.community.reunionTarget,
      completedReunions: index.completedReunions ?? 0,
    };
  }

  async start(
    userId: string,
    requestId: string
  ): Promise<{ round: PublicReunionRound; attempt: PublicReunionAttempt }> {
    const now = this.now();
    const index = migrateIndex(
      await read(this.redis, indexKey, emptyIndex()),
      now
    );
    const activeId = index.activeReunionId;
    if (!activeId)
      throw new RunError('The Reunion is not unlocked yet.', 409);
    await this.ensureRound(
      activeId,
      index.reunionRound ?? 1,
      index.activeReunionUnlockedAtMs ?? now
    );

    const uKey = userKey(userId);
    const rKey = reunionKey(activeId);
    return this.runTx(uKey, [rKey], async (get) => {
      const rawUser = await get(uKey);
      const rawRound = await get(rKey);
      if (!rawRound) throw new RunError('Reunion round unavailable.', 404);
      const round = JSON.parse(rawRound) as StoredReunionRound;
      if (round.status !== 'active')
        throw new RunError('This Reunion round is already complete.', 409);

      const state: UserRuns = rawUser ? JSON.parse(rawUser) : { ranked: {} };
      const existing = state.reunionAttempt;
      if (existing?.startRequestId === requestId) {
        return {
          writes: {},
          result: {
            round: publicRound(round),
            attempt: publicAttempt(existing),
          },
        };
      }
      if (existing) {
        expireAttempt(existing, round, now);
        if (existing.roundId !== round.roundId && existing.status === 'active') {
          existing.status = 'ended';
          existing.reason = 'Previous Reunion round ended.';
        }
        if (existing.status === 'active' && existing.roundId === round.roundId)
          throw new RunError(
            'Resume or end your active Reunion exploration first.',
            409
          );
      }

      const fresh: StoredReunionAttempt = {
        attemptId: this.uuid(),
        userId,
        roundId: round.roundId,
        startRequestId: requestId,
        status: 'active',
        startedAtMs: now,
        expiresAtMs: now + gameConfig.run.maxDurationMs,
        sequence: 0,
        actions: [],
        receipts: [],
        discoveredByPlayer: [],
        recordedWalls: [],
        recordedCells: [],
        sonarPulses: 0,
        collisions: 0,
        steps: 0,
      };
      state.reunionAttempt = fresh;
      return {
        writes: { [uKey]: JSON.stringify(state) },
        result: {
          round: publicRound(round),
          attempt: publicAttempt(fresh),
        },
      };
    });
  }

  async sync(
    userId: string,
    request: ReunionSyncRequest
  ): Promise<ReunionSyncResponse> {
    const checked = validateActions(request.actions);
    if (!checked.count) throw new RunError('Empty checkpoint.');
    const hash = digest([request.sequence, checked.actions]);
    const now = this.now();
    const uKey = userKey(userId);

    // Peek at user's attempt roundId so we can watch the exact round key.
    const peek = await read<UserRuns>(this.redis, uKey, { ranked: {} });
    const roundId = peek.reunionAttempt?.roundId;
    if (!roundId || peek.reunionAttempt?.attemptId !== request.attemptId)
      throw new RunError('Reunion attempt not found.', 404);
    const rKey = reunionKey(roundId);

    return this.runTx(uKey, [rKey, indexKey], async (get) => {
      const rawUser = await get(uKey);
      const rawRound = await get(rKey);
      const rawIndex = await get(indexKey);
      const state: UserRuns = rawUser ? JSON.parse(rawUser) : { ranked: {} };
      const attempt = state.reunionAttempt;
      if (!attempt || attempt.attemptId !== request.attemptId || attempt.userId !== userId)
        throw new RunError('Reunion attempt not found.', 404);
      if (!rawRound) throw new RunError('Reunion round not found.', 404);
      const round = JSON.parse(rawRound) as StoredReunionRound;

      const prior = attempt.receipts.find(
        (r) => r.batchId === request.batchId || r.sequence === request.sequence
      );
      if (prior) {
        if (
          prior.batchId === request.batchId &&
          prior.sequence === request.sequence &&
          prior.digest === hash
        ) {
          const newlyDiscovered = prior.discovered
            .map((id) => round.discoveries[id])
            .filter((d): d is ReunionDiscovery => Boolean(d));
          return {
            writes: {},
            result: {
              attempt: publicAttempt(attempt),
              round: publicRound(round),
              newlyDiscovered,
            },
          };
        }
        throw new RunError('Checkpoint conflict.', 409);
      }

      if (expireAttempt(attempt, round, now)) {
        return {
          writes: { [uKey]: JSON.stringify(state) },
          result: undefined as unknown as ReunionSyncResponse,
          throwAfter: new RunError(
            attempt.status === 'completed'
              ? 'Reunion already completed.'
              : 'Attempt has ended.',
            409
          ),
        };
      }
      if (attempt.status !== 'active')
        throw new RunError('Attempt has ended.', 409);
      if (round.status === 'completed')
        throw new RunError('Reunion already completed.', 409);

      if (
        request.sequence !== attempt.sequence + 1 ||
        attempt.receipts.length >= gameConfig.run.maxBatches
      )
        throw new RunError('Checkpoint sequence rejected.', 409);

      const firstTimedAction = attempt.firstActionAtMs === undefined;
      if (firstTimedAction && checked.count !== 1)
        throw new RunError('Checkpoint the first action separately.', 409);

      const actions = compress([
        ...expand(attempt.actions),
        ...expand(checked.actions),
      ]);
      const maze = roundMaze(round);
      const verified = replay(maze, actions, { stopAtExit: false });

      if (firstTimedAction) {
        attempt.firstActionAtMs = now;
        attempt.expiresAtMs = now + gameplayRules(maze).challengeDurationMs;
      }
      if (
        verified.minimumTimeMs >
        now - (attempt.firstActionAtMs ?? attempt.startedAtMs)
      )
        throw new RunError('Checkpoint arrived too soon.', 422);

      attempt.actions = actions;
      attempt.sequence = request.sequence;
      attempt.sonarPulses = verified.sonarPulses;
      attempt.collisions = verified.collisions;
      attempt.steps = verified.steps;

      if (!round.explorers.includes(userId)) round.explorers.push(userId);
      const recordedCells = new Set(attempt.recordedCells);
      for (const cell of verified.walkedCellIds) {
        if (!recordedCells.has(cell)) {
          recordedCells.add(cell);
          attempt.recordedCells.push(cell);
          round.cells[cell] = (round.cells[cell] ?? 0) + 1;
        }
      }
      const recordedWalls = new Set(attempt.recordedWalls);
      for (const wall of verified.imprintedWallIds) {
        if (!recordedWalls.has(wall)) {
          recordedWalls.add(wall);
          attempt.recordedWalls.push(wall);
          round.walls[wall] = (round.walls[wall] ?? 0) + 1;
        }
      }

      const walkedSet = new Set(verified.walkedCellIds);
      const newlyDiscovered: ReunionDiscovery[] = [];
      const newlyDiscoveredIds: FamilyMemberId[] = [];
      for (const memberId of familyMemberIds) {
        if (round.discoveries[memberId]) continue;
        const pos = round.targets[memberId];
        if (walkedSet.has(cellId(pos))) {
          const discovery: ReunionDiscovery = {
            memberId,
            position: pos,
            discoveredBy: userId,
            discoveredAtMs: now,
            attemptId: attempt.attemptId,
          };
          round.discoveries[memberId] = discovery;
          newlyDiscovered.push(discovery);
          newlyDiscoveredIds.push(memberId);
          if (!attempt.discoveredByPlayer.includes(memberId))
            attempt.discoveredByPlayer.push(memberId);
        }
      }
      round.updatedAtMs = now;

      attempt.receipts.push({
        sequence: request.sequence,
        batchId: request.batchId,
        digest: hash,
        discovered: newlyDiscoveredIds,
      });

      const writes: Record<string, string> = {};
      if (familyMemberIds.every((id) => Boolean(round.discoveries[id]))) {
        round.status = 'completed';
        round.completedAtMs = now;
        attempt.status = 'completed';
        const index: Index = migrateIndex(
          rawIndex ? JSON.parse(rawIndex) : emptyIndex(),
          now
        );
        index.completedReunions = (index.completedReunions ?? 0) + 1;
        index.lastCompletedReunionId = round.roundId;
        if (index.activeReunionId === round.roundId)
          index.activeReunionId = undefined;
        tryUnlockReunion(index, now);
        writes[indexKey] = JSON.stringify(index);
      }

      writes[uKey] = JSON.stringify(state);
      writes[rKey] = JSON.stringify(round);
      return {
        writes,
        result: {
          attempt: publicAttempt(attempt),
          round: publicRound(round),
          newlyDiscovered,
        },
      };
    });
  }

  async timeout(
    userId: string,
    attemptId: string,
    value: unknown
  ): Promise<{ attempt: PublicReunionAttempt; round: PublicReunionRound | null }> {
    const now = this.now();
    const uKey = userKey(userId);
    const peek = await read<UserRuns>(this.redis, uKey, { ranked: {} });
    const roundId = peek.reunionAttempt?.roundId;
    const rKey = roundId ? reunionKey(roundId) : undefined;

    return this.runTx(uKey, rKey ? [rKey] : [], async (get) => {
      const rawUser = await get(uKey);
      const state: UserRuns = rawUser ? JSON.parse(rawUser) : { ranked: {} };
      const attempt = state.reunionAttempt;
      if (!attempt || attempt.attemptId !== attemptId || attempt.userId !== userId)
        throw new RunError('Reunion attempt not found.', 404);
      const rawRound = rKey ? await get(rKey) : undefined;
      const round = rawRound ? (JSON.parse(rawRound) as StoredReunionRound) : null;
      let changed = expireAttempt(attempt, round, now);
      if (attempt.status === 'expired') {
        changed = timedOutReunionStats(attempt, round, value) || changed;
      }
      return {
        writes: changed ? { [uKey]: JSON.stringify(state) } : {},
        result: {
          attempt: publicAttempt(attempt),
          round: round ? publicRound(round) : null,
        },
      };
    });
  }

  async abandon(
    userId: string,
    attemptId: string
  ): Promise<{ attempt: PublicReunionAttempt; round: PublicReunionRound | null }> {
    const now = this.now();
    const uKey = userKey(userId);
    const peek = await read<UserRuns>(this.redis, uKey, { ranked: {} });
    const roundId = peek.reunionAttempt?.roundId;
    const rKey = roundId ? reunionKey(roundId) : undefined;

    return this.runTx(uKey, rKey ? [rKey] : [], async (get) => {
      const rawUser = await get(uKey);
      const state: UserRuns = rawUser ? JSON.parse(rawUser) : { ranked: {} };
      const attempt = state.reunionAttempt;
      if (!attempt || attempt.attemptId !== attemptId || attempt.userId !== userId)
        throw new RunError('Reunion attempt not found.', 404);
      const rawRound = rKey ? await get(rKey) : undefined;
      const round = rawRound ? (JSON.parse(rawRound) as StoredReunionRound) : null;
      let changed = expireAttempt(attempt, round, now);
      if (attempt.status === 'active') {
        attempt.status = 'ended';
        attempt.reason = 'Exploration ended.';
        changed = true;
      }
      return {
        writes: changed ? { [uKey]: JSON.stringify(state) } : {},
        result: {
          attempt: publicAttempt(attempt),
          round: round ? publicRound(round) : null,
        },
      };
    });
  }
}
