import { expect, it } from 'vitest';
import {
  chooseDifficulty,
  generateChallenge,
} from '../../src/server/challenge/generateChallenge';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
import {
  dailyV2,
  difficulties,
  gameplayRules,
  gameConfig,
} from '../../src/shared/config/gameConfig';
import { validateGeneratedMaze } from '../../src/shared/challenge/generateMaze';
import { replay } from '../../src/shared/runs/replay';
import { GameController } from '../../src/client/game/GameController';
import { SonarVisuals } from '../../src/client/game/SonarVisuals';
import { visibleWalls } from '../../src/client/game/sonarVisibility';
import {
  applyImprintPulse,
  emptyImprintHistory,
} from '../../src/shared/imprint/echoImprint';
import { keysToExit } from '../browser/daily-route.mjs';
import { fixture } from '../helpers/runFixture';
import { compress, type Action } from '../../src/shared/runs/actions';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { communityRoutes } from '../../src/server/community/routes';

const secret = 'fixture-for-v4';
const date = '2027-02-01';
const daily = generateChallenge(date, secret, 2);

const profileDates = {
  easy: '2027-02-05',
  medium: '2027-02-03',
  hard: date,
} as const;
it('pins the original published v4 layout', () => {
  expect(daily.challenge.layoutHash).toBe(
    'd0ee0ef05af68169e9714ffb0d255cb524d66aea92d021bbbe73dbbecf500255'
  );
});

it('publishes deterministic, solvable weighted puzzles across two years', () => {
  const counts = { easy: 0, medium: 0, hard: 0 };
  for (let day = 0; day < 730; day++) {
    const date = new Date(Date.UTC(2027, 0, 1 + day))
      .toISOString()
      .slice(0, 10);
    const puzzle = generateChallenge(date, secret, 2);
    const difficulty = chooseDifficulty(secret, date);
    counts[difficulty]++;
    expect(puzzle.challenge.difficulty).toBe(difficulty);
    expect(generateChallenge(date, secret, 2)).toEqual(puzzle);
    const profile = dailyV2.profiles[difficulty];
    const stats = validateGeneratedMaze(decodeMaze(puzzle.maze));
    expect(puzzle.maze.width).toBe(profile.width);
    const route = keysToExit(puzzle.maze);
    expect(stats.routeLength).toBe(route.length);
    expect(
      route.filter((key, i) => i && key !== route[i - 1]).length
    ).toBeGreaterThanOrEqual(profile.minTurns);
    expect(stats.mirrors).toBe(profile.mirrorCount);
    // Tree exploration visiting each corridor in both directions, at the slowed cadence.
    const fullWalkMs =
      2 *
      (puzzle.maze.cells.length - 1) *
      Math.ceil(
        (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
      );
    expect(fullWalkMs).toBeLessThan(gameConfig.run.challengeDurationMs);
  }
  for (const difficulty of difficulties)
    expect(
      Math.abs(
        counts[difficulty] / 730 - dailyV2.profiles[difficulty].weight / 100
      )
    ).toBeLessThan(0.06);
  console.info('730 daily difficulty draws:', counts);
}, 20000);

it.each(difficulties)(
  'uses the %s sonar profile in replay, live play and wall rendering',
  (difficulty) => {
    const maze = decodeMaze(
      generateChallenge(profileDates[difficulty], secret, 2).maze
    );
    const rules = gameplayRules(maze);
    let now = 0;
    const game = new GameController(maze, () => now);
    const actions = [];
    for (let i = 0; i < 3; i++) {
      expect(game.sendEcho()).toBe(true);
      actions.push({ type: 'sonar' });
      now += gameConfig.sonarCooldownMs;
    }
    expect(
      game
        .getSnapshot()
        .imprints.map((w) => w.wallId)
        .sort()
    ).toEqual(replay(maze, actions).imprintedWallIds);
    const pulse = game.getSnapshot().pulses[0]!;
    const visuals = new SonarVisuals(maze.width, maze.height, undefined, rules);
    const hit = pulse.result.wallArrivalData.find((h) => h.arrivalStep === 0)!;
    const index = visuals.walls.findIndex((w) => w.id === hit.wallId);
    const duration = { easy: 5000, medium: 3500, hard: 2000 }[difficulty];
    for (const reduced of [true, false]) {
      for (const age of [0, duration - 1, duration]) {
        visuals.update([pulse], age, reduced);
        expect(visuals.strengths[index]).toBe(
          visibleWalls([pulse], age, reduced, rules).get(hit.wallId) ?? 0
        );
        expect(visuals.strengths[index]! > 0).toBe(age < duration);
      }
      expect(visuals.fallback).toBe(false);
    }
    game.advance(
      pulse.startedAtMs + 2 * gameConfig.sonarCooldownMs + rules.pulseLifetimeMs
    );
    expect(game.getSnapshot().pulses).toHaveLength(0);
    let history = emptyImprintHistory();
    for (const [index, distance] of [
      rules.sonarRangeCells,
      rules.sonarRangeCells,
      rules.sonarRangeCells,
      1,
    ].entries()) {
      const hit = {
        wallId: 'H:0:0',
        arrivalStep: distance,
        distanceUnits: distance,
      };
      history = applyImprintPulse(
        history,
        index + 1,
        { wallArrivalData: [hit, hit], reflectedSegments: [] },
        4,
        rules.imprintMaxRadiusCells
      ).history;
      expect(history.walls.get(hit.wallId)).toEqual({
        detections: index + 1,
        imprinted: index === 3,
      });
    }
    const { difficulty: profileId, ...withoutDifficulty } = maze;
    expect(profileId).toBe(difficulty);
    expect(() =>
      decodeMaze({ ...withoutDifficulty, cells: Array.from(maze.cells) })
    ).toThrow();
  }
);

it('keeps ranked difficulty authoritative and validates practice retries against the published daily', async () => {
  const f = fixture();
  Object.assign(
    f.challenge,
    generateChallenge(f.challenge.challenge.utcDate, secret, 2)
  );
  const api = createRunRoutes(
    () => f.service,
    () => 'player',
    f.now
  );
  const start = (mode: string, requestId: string, difficulty?: string) =>
    api.request('/start', {
      method: 'POST',
      body: JSON.stringify({ mode, requestId, difficulty }),
    });
  expect((await start('practice', 'p')).status).toBe(409);
  expect((await start('practice', 'p', 'hard')).status).toBe(400);
  expect((await start('ranked', 'r', 'easy')).status).toBe(400);
  expect((await start('practice', 'p', 'invalid')).status).toBe(400);
  const ranked = await (await start('ranked', 'r')).json();
  await f.service.abandon('player', ranked.runId);
  const practice = await (await start('practice', 'p')).json();
  expect(practice.runId).not.toBe(ranked.runId);
  expect(practice.challenge).toEqual(ranked.challenge);
  expect(await (await start('practice', 'p')).json()).toEqual(practice);
  expect((await start('practice', 'p', 'easy')).status).toBe(400);
  await f.service.sync('player', {
    runId: practice.runId,
    sequence: 1,
    batchId: 'first',
    actions: [{ type: 'sonar' }],
  });
  const resumed = (await f.service.active('player')).run!;
  expect(resumed.expiresAtMs - resumed.firstActionAtMs!).toBe(300000);
  f.advance(300000);
  expect((await f.service.active('player')).run?.status).toBe('expired');
  const again = await (await start('practice', 'again')).json();
  expect(again.runId).not.toBe(practice.runId);
  expect(again.challenge).toEqual(ranked.challenge);
  expect(f.redis.values.has('community:1:index')).toBe(false);
  expect((await start('ranked', 'second')).status).toBe(409);
});

it('projects the size of the verified ranked puzzle into the community map', async () => {
  const f = fixture();
  const date = f.challenge.challenge.utcDate;
  Object.assign(f.challenge, generateChallenge(date, secret, 2));
  const run = await f.service.start('a', 'ranked', 's');
  await f.service.sync('a', {
    runId: run.runId,
    sequence: 1,
    batchId: 'first',
    actions: [{ type: 'sonar' }],
  });
  const keys = {
    ArrowUp: 'N',
    ArrowRight: 'E',
    ArrowDown: 'S',
    ArrowLeft: 'W',
  } as const;
  const actions: Action[] = [
    { type: 'sonar' },
    ...keysToExit(run.challenge.maze).map((key) => ({
      type: 'move' as const,
      direction: keys[key],
    })),
  ];
  f.advance(100000);
  expect(
    (await f.service.submit('a', run.runId, compress(actions))).status
  ).toBe('verified');
  const api = communityRoutes(
    () => f.redis,
    () => 'a',
    () => new Date(f.now())
  );
  const map = await (await api.request('/community/map?day=today')).json();
  expect(map.width).toBe(run.challenge.maze.width);
  expect(map.height).toBe(run.challenge.maze.height);
  expect(map.cells['C:0:0']).toBe(1);
  expect(generateChallenge(date, secret).challenge.id).not.toBe(
    run.challenge.challenge.id
  );
});
