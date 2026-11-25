import { describe, expect, it } from 'vitest';
import {
  challengeId,
  decodeMaze,
  utcChallengeDate,
  validateDate,
} from '../../src/shared/challenge/dailyChallenge';
import {
  generateMazeV1,
  seededRandom,
  distancesFromStart,
  validateGeneratedMaze,
} from '../../src/shared/challenge/generateMaze';
import {
  deriveSeed,
  generateChallenge,
  layoutHash,
} from '../../src/server/challenge/generateChallenge';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { mirrorAt, edgeAt } from '../../src/shared/maze/compactMaze';
import { directions, offsets } from '../../src/shared/maze/mazeIds';
import { traceSonar } from '../../src/shared/sonar/traceSonar';

const secret = 'test-only-daily-fixture';
describe('daily generation', () => {
  it('pins the version-1 seed and layout contract', () => {
    const current = generateChallenge('2026-11-18', secret);
    const legacyHash = layoutHash({
      ...decodeMaze(current.maze),
      rulesVersion: 1,
    });
    expect(current.challenge.layoutHash).not.toBe(legacyHash);
    expect({
      seed: deriveSeed(secret, '2026-11-18', 1, 0),
      hash: legacyHash,
    }).toMatchInlineSnapshot(`
      {
        "hash": "4a02098aad4acbb5551661389201e688913cd78f18c7c324c07764e07e44735e",
        "seed": 3075800720,
      }
    `);
  });
  it('uses UTC dates, validates dates and versions, and handles midnight/leap days', () => {
    expect(utcChallengeDate(new Date('2026-11-18T01:00:00+02:00'))).toBe(
      '2026-11-17'
    );
    expect(utcChallengeDate(new Date('2026-11-18T00:00:00Z'))).toBe(
      '2026-11-18'
    );
    expect(challengeId('2028-02-29', 2)).toBe('2028-02-29:v2');
    expect(challengeId('2028-02-29', 1)).not.toBe(challengeId('2028-02-29', 2));
    for (const date of ['2026-02-29', '2026-02-30', '2026-13-01', 'x'])
      expect(() => validateDate(date)).toThrow();
    expect(() => utcChallengeDate(new Date(NaN))).toThrow();
    expect(() => challengeId('2026-11-18', 0)).toThrow();
  });
  it('uses deterministic integer PRNG and domain-separated secret seed derivation', () => {
    const a = seededRandom(123),
      b = seededRandom(123);
    const values = Array.from({ length: 100 }, () => a());
    expect(values).toEqual(Array.from({ length: 100 }, () => b()));
    expect(
      values.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff)
    ).toBe(true);
    expect(seededRandom(0)()).not.toBe(0);
    const seeds = [
      deriveSeed(secret, '2026-11-18', 1, 0),
      deriveSeed(secret, '2026-11-19', 1, 0),
      deriveSeed(secret, '2026-11-18', 2, 0),
      deriveSeed(secret, '2026-11-18', 1, 1),
      deriveSeed('different', '2026-11-18', 1, 0),
    ];
    expect(new Set(seeds).size).toBe(seeds.length);
    expect(deriveSeed(secret, '2026-11-18', 1, 0)).toBe(seeds[0]);
    for (const value of ['', '   ', undefined, 123])
      expect(() => generateChallenge('2026-11-18', value as string)).toThrow(
        'MAZE_SEED_SECRET'
      );
    expect(() => generateChallenge('2026-11-18', secret, 2)).toThrow(
      'Unsupported'
    );
  });
  it('produces connected validated mazes for 365 consecutive dates, with useful mirrors', () => {
    const hashes = new Set<string>();
    for (let day = 0; day < 365; day++) {
      const date = utcChallengeDate(new Date(Date.UTC(2026, 0, 1 + day)));
      const first = generateChallenge(date, secret),
        second = generateChallenge(date, secret);
      expect(second).toEqual(first);
      const maze = decodeMaze(first.maze),
        stats = validateGeneratedMaze(maze),
        distances = distancesFromStart(maze);
      expect(stats.routeLength).toBe(Math.max(...distances));
      expect(stats.mirrors).toBe(gameConfig.dailyV1.mirrorCount);
      expect(layoutHash(maze)).toBe(first.challenge.layoutHash);
      hashes.add(first.challenge.layoutHash);
      for (let y = 0; y < maze.height; y++)
        for (let x = 0; x < maze.width; x++)
          if (mirrorAt(maze, { x, y })) {
            for (const direction of directions)
              if (edgeAt(maze, { x, y }, direction) === null) {
                const delta = offsets[direction],
                  origin = { x: x + delta.x, y: y + delta.y };
                const segment = traceSonar(
                  maze,
                  origin,
                  1
                ).reflectedSegments.find(
                  (s) => s.cell.x === x && s.cell.y === y
                );
                expect(segment).toBeDefined();
                const mount = segment!.turn!;
                expect(mount.orientation).toBe(mirrorAt(maze, { x, y }));
                expect(mount.x).toBe(edgeAt(maze, { x, y }, 'W') ? 3 : 13);
                expect(mount.y).toBe(edgeAt(maze, { x, y }, 'N') ? 3 : 13);
                expect(edgeAt(maze, { x, y }, segment!.direction)).toBeNull();
              }
          }
      const wire = JSON.stringify(first);
      expect(wire).not.toContain(secret);
      expect(wire).not.toContain('seed');
    }
    expect(hashes.size).toBe(365);
  });
  it('rejects malformed packed payloads instead of silently truncating bytes', () => {
    const record = generateChallenge('2026-11-18', secret);
    const unknownRules = JSON.parse(JSON.stringify(record.maze));
    unknownRules.rulesVersion = 99;
    expect(() => decodeMaze(unknownRules)).toThrow('rules version');
    expect(() =>
      decodeMaze({ ...record.maze, cells: [...record.maze.cells, 0] })
    ).toThrow();
    const cells = [...record.maze.cells];
    cells[0] = 256;
    expect(() => decodeMaze({ ...record.maze, cells })).toThrow();
    expect(() => decodeMaze({ ...record.maze, width: 1e9 })).toThrow();
    const maze = decodeMaze(record.maze);
    maze.cells[0] = 0;
    expect(() => validateGeneratedMaze(maze)).toThrow();
  });
  it('retries invalid candidates deterministically within its bounded budget', () => {
    // Find a fixture whose first candidate fails the difficulty filter.
    let date = '';
    for (let day = 0; day < 365; day++) {
      const candidate = utcChallengeDate(new Date(Date.UTC(2026, 0, 1 + day)));
      try {
        generateMazeV1(
          deriveSeed(secret, candidate, 1, 0),
          challengeId(candidate, 1)
        );
      } catch {
        date = candidate;
        break;
      }
    }
    expect(date).not.toBe('');
    const result = generateChallenge(date, secret);
    expect(generateChallenge(date, secret)).toEqual(result);
    let found = false;
    for (
      let retry = 1;
      retry < gameConfig.dailyV1.maxGenerationAttempts;
      retry++
    ) {
      let maze;
      try {
        maze = generateMazeV1(
          deriveSeed(secret, date, 1, retry),
          challengeId(date, 1)
        );
      } catch {
        continue;
      }
      expect(layoutHash({ ...maze, rulesVersion: 2 })).toBe(
        result.challenge.layoutHash
      );
      found = true;
      break;
    }
    expect(found).toBe(true);
  });
});
