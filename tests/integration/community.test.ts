import { expect, it } from 'vitest';
import { fixture, winning } from '../helpers/runFixture';
import { communityRoutes } from '../../src/server/community/routes';
import {
  dayKey,
  indexKey,
  read,
  emptyIndex,
  emptyDay,
  contribute,
  displayDate,
  standings,
  streak,
} from '../../src/server/community/community';
import { gameConfig } from '../../src/shared/config/gameConfig';
import type { VerifiedResult } from '../../src/shared/runs/types';
import { generateChamber } from '../../src/shared/challenge/generateMaze';

const today = '2026-11-18';
it.each([
  'watch',
  'get',
  'watch-community',
  'index-read',
  'day-read',
  'multi',
  'mset',
  'exec-before',
  'exec-after',
])('recovers a completion interrupted at %s', async (stage) => {
  const f = fixture(),
    run = await f.service.start('alice', 'ranked', 's');
  f.advance(6000);
  const get = f.redis.get.bind(f.redis);
  f.redis.get = async (key) => {
    if (key === indexKey) f.redis.fail('index-read');
    if (key === dayKey(today)) f.redis.fail('day-read');
    return get(key);
  };
  f.redis.fault = stage;
  await expect(f.service.submit('alice', run.runId, winning)).rejects.toThrow();
  expect(f.redis.values.has(indexKey)).toBe(stage === 'exec-after');
  expect(f.redis.values.has(dayKey(today))).toBe(stage === 'exec-after');
  for (let i = 0; i < 2; i++)
    expect((await f.service.submit('alice', run.runId, winning)).status).toBe(
      'verified'
    );
  expect((await read(f.redis, indexKey, emptyIndex())).total).toBe(1);
  const day = await read(f.redis, dayKey(today), emptyDay());
  expect(day.players).toHaveLength(1);
  expect(day.histogram).toEqual({ 1: 1 });
  expect(Object.values(day.cells)).toEqual(Array(11).fill(1));
});
it('keeps distinct concurrent contributors after retry and preserves map gates across practice', async () => {
  const f = fixture();
  let user = 'a';
  const app = communityRoutes(
    () => f.redis,
    () => user,
    () => new Date(f.now())
  );
  const json = async (path: string) => (await app.request(path)).json();
  const initialPreview = (await json('/community/preview')) as Record<string, unknown>;
  expect(initialPreview.todayCompletions).toBe(0);
  expect('todayAvgCompletionMs' in initialPreview).toBe(false);
  expect((await app.request('/community/map')).status).toBe(403);
  expect((await app.request('/community/chamber')).status).toBe(403);
  const users = ['a', 'b', 'c'];
  const runs = await Promise.all(
    users.map((u) => f.service.start(u, 'ranked', 's'))
  );
  f.advance(8000);
  const submit = (u: string, i: number) =>
    f.service.submit(u, runs[i]!.runId, winning);
  const results = await Promise.allSettled(users.map(submit));
  expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
  for (const [i, u] of users.entries()) {
    const dup = await submit(u, i);
    expect(dup.verificationState).toBe('already_recorded');
  }
  expect((await json('/community/map')).cells['C:0:0']).toBe(3);
  const preview = await json('/community/preview');
  expect(preview).toEqual({
    today,
    date: today,
    daysPlayed: 1,
    completions: 3,
    discoveries: 0,
    fallback: false,
    total: 3,
    points: 3,
    target: gameConfig.community.reunionTarget,
    unlocked: false,
    reunionRound: 0,
    completedReunions: 0,
    ownPoints: 1,
    todayCompletions: 3,
    todayAvgCompletionMs: 8000,
  });
  user = 'outsider';
  const dnf = await f.service.start(user, 'ranked', 'd');
  await f.service.abandon(user, dnf.runId);
  const p = await f.service.start(user, 'practice', 'p');
  f.advance(8000);
  await f.service.submit(user, p.runId, winning);
  expect((await app.request('/community/map?day=latest')).status).toBe(403);
  expect((await json('/community/preview')).total).toBe(3);
  user = 'a';
  expect(await json('/player/streak')).toEqual({
    current: 1,
    lastDate: today,
    completedToday: true,
  });
  f.advance(86400000);
  expect((await json('/community/preview')).fallback).toBe(true);
  expect((await app.request('/community/map?day=latest')).status).toBe(403);
  expect((await json('/player/streak')).current).toBe(1);
});
it('counts unique IDs, ranks by cost then time, highlights tied costs and unlocks permanently', async () => {
  const index = emptyIndex(),
    day = emptyDay();
  const first: VerifiedResult = {
    userId: 'x',
    challengeId: today + ':v1',
    effectiveEchoCost: 3,
    completionTimeMs: 6000,
    completedAtMs: 10000,
    sonarPulses: 2,
    collisions: 1,
    imprintedWallIds: ['H:1:0', 'H:1:0'],
    walkedCellIds: ['C:0:0', 'C:0:0'],
  };
  for (let i = 0; i < gameConfig.community.reunionTarget; i++) {
    const result = {
      ...first,
      userId: 'player' + i,
      completionTimeMs: 6000 + i,
      effectiveEchoCost: i === 0 ? 4 : 3,
    };
    contribute(index, day, result);
    contribute(index, day, result);
    expect(index.unlocked).toBe(i === gameConfig.community.reunionTarget - 1);
  }
  expect(day.walls['H:1:0']).toBe(index.total);
  expect(day.cells['C:0:0']).toBe(index.total);
  const board = standings(day, today, 'player0');
  expect(board.top.map((p) => p.userId)).toEqual([
    'player1',
    'player2',
    'player3',
    'player4',
    'player5',
  ]);
  expect(board.ownRank).toBe(index.total);
  expect(board.percentile).toBe(1);
  expect(displayDate(index, '2026-11-20')).toBe(today);
  const tomorrow = '2026-11-19';
  contribute(index, emptyDay(), { ...first, challengeId: tomorrow + ':v1' });
  expect(index.unlocked).toBe(true);
  const app = communityRoutes(
    () => ({ get: async () => JSON.stringify(index) }),
    () => undefined
  );
  const chamber = await (await app.request('/community/chamber')).json();
  expect(chamber.challengeId).toBe('chamber:v1');
  expect(chamber.cells).toEqual(Array.from(generateChamber().cells));
  expect(chamber.width).toBeGreaterThan(gameConfig.dailyV1.width);
  expect(chamber.cells.some((c: number) => c & 48)).toBe(true);
  const ranked = { runId: 'r', status: 'verified' as const, result: first };
  expect(
    streak(
      { ranked: { [today + ':v1']: ranked, [tomorrow + ':v1']: ranked } },
      tomorrow
    ).current
  ).toBe(2);
  expect(
    streak({ ranked: { [today + ':v1']: ranked } }, '2026-11-21').current
  ).toBe(0);
});

it('projects a legacy result once and serves the earlier full map only after today is verified', async () => {
  const f = fixture(),
    run = await f.service.start('a', 'ranked', 's');
  f.advance(8000);
  await f.service.submit('a', run.runId, winning);
  const key = 'runs:user:1:a',
    stored = JSON.parse(f.redis.values.get(key)!);
  delete stored.ranked[run.challenge.challenge.id].contributed;
  f.redis.values.set(key, JSON.stringify(stored));
  f.redis.values.delete(indexKey);
  f.redis.values.delete(dayKey(today));
  await f.service.active('a');
  await f.service.active('a');
  expect((await read(f.redis, indexKey, emptyIndex())).total).toBe(1);
  for (const user of ['b', 'c']) {
    const r = await f.service.start(user, 'ranked', 's');
    f.advance(8000);
    await f.service.submit(user, r.runId, winning);
  }
  f.advance(86400000);
  const app = communityRoutes(
    () => f.redis,
    () => 'a',
    () => new Date(f.now())
  );
  expect((await app.request('/community/map')).status).toBe(403);
  // Same test maze, published with the following UTC day's identity.
  f.challenge.challenge.id = '2026-11-19:v1';
  f.challenge.maze = {
    ...f.challenge.maze,
    challengeId: f.challenge.challenge.id,
  };
  f.challenge.challenge.utcDate = '2026-11-19';
  const r = await f.service.start('a', 'ranked', 'new');
  f.advance(8000);
  expect((await f.service.submit('a', r.runId, winning)).status).toBe(
    'verified'
  );
  expect(await (await app.request('/community/map')).json()).toMatchObject({
    date: today,
    fallback: true,
    cells: { 'C:0:0': 3 },
  });
  expect(
    await (await app.request('/community/map?day=today')).json()
  ).toMatchObject({
    date: '2026-11-19',
    fallback: false,
    cells: { 'C:0:0': 1 },
  });
  expect(await (await app.request('/player/streak')).json()).toMatchObject({
    current: 2,
  });
});
