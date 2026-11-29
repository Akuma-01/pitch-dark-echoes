import { expect, it } from 'vitest';
import { Hono } from 'hono';
import {
  contribute,
  dayKey,
  emptyDay,
  emptyIndex,
  indexKey,
  migrateIndex,
  read,
  reunionKey,
  type Index,
} from '../../src/server/community/community';
import { communityRoutes } from '../../src/server/community/routes';
import { generateChallenge } from '../../src/server/challenge/generateChallenge';
import { createReunionRoutes } from '../../src/server/reunion/reunionRoutes';
import {
  ReunionService,
  type StoredReunionRound,
} from '../../src/server/reunion/reunionService';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { distancesFromCell } from '../../src/shared/challenge/generateMaze';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { directions, offsets } from '../../src/shared/maze/mazeIds';
import { compress, type Action } from '../../src/shared/runs/actions';
import type { CellPosition, Direction } from '../../src/shared/types/maze';
import { fixture, winning } from '../helpers/runFixture';

const secret = 'reunion-integration-secret';

function shortestPath(
  maze: ReturnType<typeof decodeMaze>,
  from: CellPosition,
  to: CellPosition
): Direction[] {
  const distances = distancesFromCell(maze, to);
  const path: Direction[] = [];
  let cur = { ...from };
  while (cur.x !== to.x || cur.y !== to.y) {
    const currentDist = distances[cur.y * maze.width + cur.x]!;
    const dir = directions.find((d) => {
      const next = { x: cur.x + offsets[d].x, y: cur.y + offsets[d].y };
      if (
        next.x < 0 ||
        next.y < 0 ||
        next.x >= maze.width ||
        next.y >= maze.height
      )
        return false;
      const bit = { N: 1, E: 2, S: 4, W: 8 }[d];
      if (maze.cells[cur.y * maze.width + cur.x]! & bit) return false;
      return distances[next.y * maze.width + next.x] === currentDist - 1;
    })!;
    path.push(dir);
    cur = { x: cur.x + offsets[dir].x, y: cur.y + offsets[dir].y };
  }
  return path;
}

function makeHarness() {
  const f = fixture();
  let currentUser: string | undefined = 'alice';
  const reunion = new ReunionService(f.redis, async () => secret, f.now);
  const api = new Hono()
    .route(
      '/runs',
      createRunRoutes(
        () => f.service,
        () => currentUser,
        f.now
      )
    )
    .route(
      '/community/reunion',
      createReunionRoutes(
        () => reunion,
        () => currentUser,
        f.now
      )
    )
    .route(
      '/',
      communityRoutes(
        () => f.redis,
        () => currentUser,
        () => new Date(f.now())
      )
    );
  return {
    f,
    reunion,
    api,
    setUser: (u: string | undefined) => {
      currentUser = u;
    },
  };
}

function awardPoints(
  f: ReturnType<typeof fixture>,
  points: number,
  prefix = 'p'
) {
  const index = f.redis.values.has(indexKey)
    ? (JSON.parse(f.redis.values.get(indexKey)!) as Index)
    : emptyIndex();
  const day = f.redis.values.has(dayKey('2026-11-18'))
    ? JSON.parse(f.redis.values.get(dayKey('2026-11-18'))!)
    : emptyDay();
  let remaining = points;
  let counter = 0;
  while (remaining > 0) {
    const difficulty =
      remaining >= 3 ? 'hard' : remaining >= 2 ? 'medium' : 'easy';
    const w = difficulty === 'hard' ? 3 : difficulty === 'medium' ? 2 : 1;
    contribute(index, day, {
      userId: `${prefix}-${++counter}`,
      challengeId: '2026-11-18:v2',
      difficulty,
      sonarPulses: 1,
      collisions: 0,
      effectiveEchoCost: 1,
      completionTimeMs: 5000,
      completedAtMs: f.now(),
      imprintedWallIds: ['H:0:0'],
      walkedCellIds: ['C:0:0'],
    });
    remaining -= w;
  }
  f.redis.values.set(indexKey, JSON.stringify(index));
  f.redis.values.set(dayKey('2026-11-18'), JSON.stringify(day));
}

it('migrates legacy Chamber progress proportionally and preserves banked surplus', () => {
  expect(
    migrateIndex({ total: 0, unlocked: false, dates: {} }, 1000)
  ).toMatchObject({
    pointsVersion: 1,
    points: 0,
    reunionRound: 0,
    unlocked: false,
  });

  const nineteen = migrateIndex(
    { total: 19, unlocked: false, dates: {} },
    1000
  );
  expect(nineteen).toMatchObject({
    pointsVersion: 1,
    total: 19,
    points: 95,
    reunionRound: 0,
    unlocked: false,
  });

  const twenty = migrateIndex({ total: 20, unlocked: true, dates: {} }, 1000);
  expect(twenty).toMatchObject({
    pointsVersion: 1,
    total: 20,
    points: 0,
    reunionRound: 1,
    activeReunionId: 'reunion:1',
    unlocked: true,
  });

  const twentyFive = migrateIndex(
    { total: 25, unlocked: true, dates: {} },
    1000
  );
  expect(twentyFive).toMatchObject({
    pointsVersion: 1,
    total: 25,
    points: 5,
    reunionRound: 1,
    activeReunionId: 'reunion:1',
    unlocked: true,
  });
});

it('awards difficulty-weighted points idempotently and banks surplus without overwriting an active Reunion', () => {
  const index = emptyIndex();
  const day = emptyDay();
  const base = {
    challengeId: '2026-11-28:v2',
    sonarPulses: 2,
    collisions: 0,
    effectiveEchoCost: 2,
    completionTimeMs: 12000,
    completedAtMs: 20000,
    imprintedWallIds: ['H:0:0'],
    walkedCellIds: ['C:0:0'],
  };

  contribute(index, day, { ...base, userId: 'u-easy', difficulty: 'easy' });
  contribute(index, day, { ...base, userId: 'u-easy', difficulty: 'easy' });
  expect(index.points).toBe(1);

  contribute(index, day, { ...base, userId: 'u-med', difficulty: 'medium' });
  expect(index.points).toBe(3);

  contribute(index, day, { ...base, userId: 'u-hard', difficulty: 'hard' });
  expect(index.points).toBe(6);

  // Reach 99 points, then award Hard (+3) -> unlocks Round 1 with 2 banked.
  for (let i = 0; i < 31; i++) {
    contribute(index, day, {
      ...base,
      userId: `filler-${i}`,
      difficulty: 'hard',
    });
  }
  expect(index.points).toBe(99);
  expect(index.activeReunionId).toBeUndefined();

  contribute(index, day, { ...base, userId: 'unlocker', difficulty: 'hard' });
  expect(index.activeReunionId).toBe('reunion:1');
  expect(index.reunionRound).toBe(1);
  expect(index.points).toBe(2);

  // Subsequent points bank above 100 while reunion:1 remains active.
  for (let i = 0; i < 40; i++) {
    contribute(index, day, {
      ...base,
      userId: `banker-${i}`,
      difficulty: 'hard',
    });
  }
  expect(index.activeReunionId).toBe('reunion:1');
  expect(index.points).toBe(122);
});

it('hides private targets, enforces auth/locks, validates discoveries concurrently, preserves daily runs, and rolls over on 5/5', async () => {
  const h = makeHarness();

  // Locked before 100 points.
  expect((await h.api.request('/community/reunion/start', { method: 'POST', body: JSON.stringify({ requestId: 'r1' }) })).status).toBe(409);

  // Award 205 points -> unlocks reunion:1 with 105 points banked for reunion:2.
  awardPoints(h.f, 205);

  // Unauthenticated cannot start, but can view public state.
  h.setUser(undefined);
  expect((await h.api.request('/community/reunion/start', { method: 'POST', body: JSON.stringify({ requestId: 'r1' }) })).status).toBe(401);
  const anonState = await (await h.api.request('/community/reunion')).json();
  expect(anonState.unlocked).toBe(true);
  expect(anonState.round.roundId).toBe('reunion:1');
  expect('targets' in anonState.round).toBe(false);
  expect(JSON.stringify(anonState)).not.toContain('"targets"');

  // Alice starts a ranked daily run first, pauses mid-run, then enters The Reunion!
  h.setUser('alice');
  const dailyChallenge = generateChallenge('2026-11-18', secret, 2);
  Object.assign(h.f.challenge, dailyChallenge);
  const dailyRun = await h.f.service.start('alice', 'ranked', 'daily-1');
  await h.f.service.sync('alice', {
    runId: dailyRun.runId,
    sequence: 1,
    batchId: 'daily-first',
    actions: [{ type: 'sonar' }],
  });

  // Start Reunion idempotently.
  const startRes = await h.api.request('/community/reunion/start', {
    method: 'POST',
    body: JSON.stringify({ requestId: 'reunion-a-1' }),
  });
  expect(startRes.status).toBe(200);
  const startedA = await startRes.json();
  const retryStart = await (
    await h.api.request('/community/reunion/start', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'reunion-a-1' }),
    })
  ).json();
  expect(retryStart.attempt.attemptId).toBe(startedA.attempt.attemptId);

  // Read stored private targets only in test server memory to drive players to valid targets.
  const storedRound = JSON.parse(
    h.f.redis.values.get(reunionKey('reunion:1'))!
  ) as StoredReunionRound;
  const maze = decodeMaze(storedRound.maze);

  // First action starts the 5-min Reunion timer.
  const firstBatch = await (
    await h.api.request('/community/reunion/sync', {
      method: 'POST',
      body: JSON.stringify({
        attemptId: startedA.attempt.attemptId,
        sequence: 1,
        batchId: 'a-1',
        actions: [{ type: 'sonar' }],
      }),
    })
  ).json();
  expect(firstBatch.attempt.firstActionAtMs).toBe(h.f.now());
  expect(firstBatch.attempt.expiresAtMs - firstBatch.attempt.firstActionAtMs).toBe(
    gameConfig.run.challengeDurationMs
  );

  // Bob also starts an exploration attempt concurrently.
  h.setUser('bob');
  const startedB = await (
    await h.api.request('/community/reunion/start', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'reunion-b-1' }),
    })
  ).json();
  await h.api.request('/community/reunion/sync', {
    method: 'POST',
    body: JSON.stringify({
      attemptId: startedB.attempt.attemptId,
      sequence: 1,
      batchId: 'b-1',
      actions: [{ type: 'sonar' }],
    }),
  });

  // Alice and Bob concurrently walk to Mother & Father (forcing a watch conflict on one of them!).
  const pathA = shortestPath(maze, maze.start, storedRound.targets.mother);
  const pathB = shortestPath(maze, maze.start, storedRound.targets.father);
  const movesA: Action[] = pathA.map((direction) => ({ type: 'move', direction }));
  const movesB: Action[] = pathB.map((direction) => ({ type: 'move', direction }));
  h.f.advance(60000);

  const [syncA, syncB] = await Promise.all([
    h.reunion.sync('alice', {
      attemptId: startedA.attempt.attemptId,
      sequence: 2,
      batchId: 'a-2',
      actions: compress(movesA),
    }),
    h.reunion.sync('bob', {
      attemptId: startedB.attempt.attemptId,
      sequence: 2,
      batchId: 'b-2',
      actions: compress(movesB),
    }),
  ]);
  expect(syncA.newlyDiscovered.map((d) => d.memberId)).toEqual(['mother']);
  expect(syncB.newlyDiscovered.map((d) => d.memberId)).toEqual(['father']);

  // Retrying lost response returns exact idempotent discovery without duplicating.
  const retrySyncA = await h.reunion.sync('alice', {
    attemptId: startedA.attempt.attemptId,
    sequence: 2,
    batchId: 'a-2',
    actions: compress(movesA),
  });
  expect(retrySyncA.newlyDiscovered.map((d) => d.memberId)).toEqual(['mother']);
  expect(retrySyncA.round.familyFound).toBe(2);

  // Bob tries to claim Mother again — should NOT be counted twice!
  const bToMother = shortestPath(
    maze,
    storedRound.targets.father,
    storedRound.targets.mother
  ).map((direction): Action => ({ type: 'move', direction }));
  h.f.advance(60000);
  const dupAttempt = await h.reunion.sync('bob', {
    attemptId: startedB.attempt.attemptId,
    sequence: 3,
    batchId: 'b-3',
    actions: compress(bToMother),
  });
  expect(dupAttempt.newlyDiscovered).toHaveLength(0);
  expect(dupAttempt.round.familyFound).toBe(2);

  // Alice's paused daily ranked run is STILL active and resumable while she explores The Reunion!
  const dailyActive = await h.f.service.active('alice');
  expect(dailyActive.run?.runId).toBe(dailyRun.runId);
  expect(dailyActive.run?.status).toBe('active');

  // Alice's Reunion attempt expires after 5 minutes, but Mother remains discovered!
  // Also verify late sync after expiry CANNOT discover Sibling.
  const aToSibling = shortestPath(
    maze,
    storedRound.targets.mother,
    storedRound.targets.sibling
  ).map((direction): Action => ({ type: 'move', direction }));
  h.f.advance(gameConfig.run.challengeDurationMs);
  h.setUser('alice');
  const lateSync = await h.api.request('/community/reunion/sync', {
    method: 'POST',
    body: JSON.stringify({
      attemptId: startedA.attempt.attemptId,
      sequence: 3,
      batchId: 'a-late',
      actions: compress(aToSibling),
    }),
  });
  expect(lateSync.status).toBe(409);

  // Alice starts a fresh Reunion exploration attempt (retries allowed!) and finds Sibling + Grandparent,
  // then Carol finds Pet (the 5th member) -> completes Round 1 & auto-rolls over to Round 2 (105 banked >= 100)!
  const startedA2 = await (
    await h.api.request('/community/reunion/start', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'reunion-a-2' }),
    })
  ).json();
  await h.reunion.sync('alice', {
    attemptId: startedA2.attempt.attemptId,
    sequence: 1,
    batchId: 'a2-1',
    actions: [{ type: 'sonar' }],
  });
  const toSibling = shortestPath(maze, maze.start, storedRound.targets.sibling);
  const sibToGrand = shortestPath(
    maze,
    storedRound.targets.sibling,
    storedRound.targets.grandparent
  );
  h.f.advance(90000);
  const found34 = await h.reunion.sync('alice', {
    attemptId: startedA2.attempt.attemptId,
    sequence: 2,
    batchId: 'a2-2',
    actions: compress(
      [...toSibling, ...sibToGrand].map((direction) => ({
        type: 'move' as const,
        direction,
      }))
    ),
  });
  expect(found34.newlyDiscovered.map((d) => d.memberId).sort()).toEqual([
    'grandparent',
    'sibling',
  ]);
  expect(found34.round.familyFound).toBe(4);
  expect(found34.round.status).toBe('active');

  // Carol finds Pet (5th member).
  h.setUser('carol');
  const startedC = await (
    await h.api.request('/community/reunion/start', {
      method: 'POST',
      body: JSON.stringify({ requestId: 'reunion-c-1' }),
    })
  ).json();
  await h.reunion.sync('carol', {
    attemptId: startedC.attempt.attemptId,
    sequence: 1,
    batchId: 'c-1',
    actions: [{ type: 'sonar' }],
  });
  const toPet = shortestPath(maze, maze.start, storedRound.targets.pet);
  h.f.advance(60000);
  const completed = await h.reunion.sync('carol', {
    attemptId: startedC.attempt.attemptId,
    sequence: 2,
    batchId: 'c-2',
    actions: compress(
      toPet.map((direction) => ({ type: 'move' as const, direction }))
    ),
  });
  expect(completed.newlyDiscovered.map((d) => d.memberId)).toEqual(['pet']);
  expect(completed.round.status).toBe('completed');
  expect(completed.round.familyFound).toBe(5);
  expect(completed.round.explorersCount).toBe(3);
  expect(completed.round.mazeDiscoveredPercent).toBeGreaterThan(0);

  // Check rollover to Round 2 (105 banked -> Round 2 unlocked with 5 banked!).
  const finalIndex = await read(h.f.redis, indexKey, emptyIndex());
  expect(finalIndex.completedReunions).toBe(1);
  expect(finalIndex.lastCompletedReunionId).toBe('reunion:1');
  expect(finalIndex.activeReunionId).toBe('reunion:2');
  expect(finalIndex.reunionRound).toBe(2);
  expect(finalIndex.points).toBe(5);

  // Historical completed Round 1 remains readable via ?roundId=reunion:1.
  const archived = await (
    await h.api.request('/community/reunion?roundId=reunion:1')
  ).json();
  expect(archived.round.status).toBe('completed');
  expect(Object.keys(archived.round.discoveries)).toHaveLength(5);

  // Community isolation: a second independent installation stays locked at 0 points.
  const secondCommunity = makeHarness();
  const secondPreview = await (
    await secondCommunity.api.request('/community/preview')
  ).json();
  expect(secondPreview.points).toBe(0);
  expect(secondPreview.unlocked).toBe(false);
});

it('does not count practice completions toward community Reunion points', async () => {
  const h = makeHarness();
  const ranked = await h.f.service.start('alice', 'ranked', 'r1');
  await h.f.service.abandon('alice', ranked.runId);
  const practice = await h.f.service.start('alice', 'practice', 'p1');
  h.f.advance(8000);
  await h.f.service.submit('alice', practice.runId, winning);
  const preview = await (await h.api.request('/community/preview')).json();
  expect(preview.points).toBe(0);
  expect(preview.total).toBe(0);
});
