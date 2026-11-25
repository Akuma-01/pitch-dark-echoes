import { describe, expect, it } from 'vitest';
import {
  applyImprintPulse,
  emptyImprintHistory,
  imprintRadius,
} from '../../src/shared/imprint/echoImprint';
import {
  traceSonar,
  type SonarResult,
} from '../../src/shared/sonar/traceSonar';
import { GameController } from '../../src/client/game/GameController';
import { createMirrorMaze } from '../../src/shared/maze/mirrorMaze';
import { toCompactMaze } from '../../src/shared/maze/compactMaze';
import { testMaze } from '../helpers/maze';
import type { Direction } from '../../src/shared/types/maze';

const result = (...hits: [string, number][]): SonarResult => ({
  wallArrivalData: hits.map(([wallId, distanceUnits]) => ({
    wallId,
    distanceUnits,
    arrivalStep: distanceUnits,
  })),
  reflectedSegments: [],
});

describe('Echo Imprint history', () => {
  it('counts distinct detections at any range and checks radius on the third or a later hit', () => {
    let history = emptyImprintHistory();
    const pulse = (...hits: [string, number][]) => {
      const next = applyImprintPulse(
        history,
        history.pulseNumber + 1,
        result(...hits),
        2
      );
      history = next.history;
      return next.newlyImprinted.map((hit) => hit.wallId);
    };
    const a = 'H:0:0',
      b = 'H:1:0',
      c = 'H:2:0';
    expect(pulse([a, 5], [a, 4], [b, 6], [c, 0])).toEqual([]);
    expect(pulse([a, 5], [b, 6])).toEqual([]);
    expect(pulse([a, 3], [b, 5], [c, 0])).toEqual([a]);
    expect(history.walls.get(b)).toEqual({ detections: 3, imprinted: false });
    expect(history.walls.get(c)).toEqual({ detections: 2, imprinted: false });
    expect(pulse([b, 4])).toEqual([b]);
    expect(pulse([a, 0])).toEqual([]);
    expect(history.walls.get(a)?.imprinted).toBe(true);
  });
  it('restores two temporary detections and schedules the third imprint at wall arrival', () => {
    const maze = toCompactMaze({ ...createMirrorMaze(), rulesVersion: 2 });
    let now = 0;
    const game = new GameController(maze, () => now);
    const sonar = { type: 'sonar' } as const;
    game.sendEcho();
    now = 300;
    game.sendEcho();
    expect(game.getSnapshot().imprints).toEqual([]);
    const resumed = new GameController(maze, () => now);
    resumed.restore([sonar, sonar]);
    expect(resumed.getSnapshot().imprints).toEqual([]);
    now = 600;
    expect(game.sendEcho()).toBe(true);
    expect(resumed.sendEcho()).toBe(true);
    expect(resumed.getSnapshot().imprints).toEqual(game.getSnapshot().imprints);
    expect(game.getSnapshot().imprints).toContainEqual({
      wallId: 'H:2:0',
      arrivedAtMs: 840,
    });
    now = 10000;
    game.advance(now);
    expect(game.getSnapshot().pulses).toEqual([]);
    expect(game.getSnapshot().imprints.length).toBeGreaterThan(0);
  });
  it('uses configurable pulse radii and caps later pulses', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 100].map(imprintRadius)).toEqual([
      0, 2, 3, 4, 5, 6, 6, 6,
    ]);
    for (const n of [0, -1, 1.5, Infinity, NaN])
      expect(() => imprintRadius(n)).toThrow();
  });
  it('deduplicates a pulse, requires a later detection, and keeps adjacent IDs independent', () => {
    const initial = emptyImprintHistory();
    const first = applyImprintPulse(
      initial,
      1,
      result(['H:0:0', 0], ['H:0:0', 1], ['H:1:0', 1])
    );
    expect(first.newlyImprinted).toEqual([]);
    expect(first.history.walls.get('H:0:0')?.detections).toBe(1);
    expect(initial.walls.size).toBe(0);
    const second = applyImprintPulse(first.history, 2, result(['H:0:0', 0]));
    expect(second.newlyImprinted.map((hit) => hit.wallId)).toEqual(['H:0:0']);
    expect(second.history.walls.get('H:1:0')).toEqual({
      detections: 1,
      imprinted: false,
    });
    expect(first.history.walls.get('H:0:0')?.imprinted).toBe(false);
    expect(() => applyImprintPulse(second.history, 2, result())).toThrow();
    expect(() => applyImprintPulse(second.history, 4, result())).toThrow();
  });
  it('keeps distant repeat hits temporary until an eligible actual detection', () => {
    let history = emptyImprintHistory();
    for (let n = 1; n <= 3; n++) {
      const pulse = applyImprintPulse(history, n, result(['H:4:0', 4]));
      history = pulse.history;
      expect(pulse.newlyImprinted).toEqual([]);
    }
    history = applyImprintPulse(history, 4, result()).history;
    expect(history.walls.get('H:4:0')?.imprinted).toBe(false);
    const fifth = applyImprintPulse(history, 5, result(['H:4:0', 4]));
    expect(fifth.newlyImprinted).toHaveLength(1);
    const sixth = applyImprintPulse(fifth.history, 6, result(['H:4:0', 6]));
    expect(sixth.newlyImprinted).toEqual([]);
    expect(sixth.history.walls.get('H:4:0')?.imprinted).toBe(true);
    expect(
      applyImprintPulse(sixth.history, 7, result()).history.walls.get('H:4:0')
        ?.imprinted
    ).toBe(true);
  });
  it('never imprints unseen geometry merely inside the radius', () => {
    const maze = testMaze(5, 1, ['V:2:0']);
    const trace = traceSonar(maze, maze.start, 6);
    let history = emptyImprintHistory();
    for (let n = 1; n <= 8; n++)
      history = applyImprintPulse(history, n, trace).history;
    expect(history.walls.has('V:5:0')).toBe(false);
    expect(history.walls.get('V:2:0')?.imprinted).toBe(true);
  });
  it('schedules permanent visibility at qualifying arrival, survives expiry, and clears on restart', () => {
    const maze = toCompactMaze(createMirrorMaze());
    let now = 0;
    const game = new GameController(maze, () => now);
    game.sendEcho();
    expect(game.getSnapshot().imprints).toEqual([]);
    expect(
      game.getSnapshot().mirrors.find((m) => m.position.x === 3)?.arrivedAtMs
    ).toBe(360);
    now = 300;
    game.sendEcho();
    const snapshot = game.getSnapshot();
    expect(
      snapshot.imprints.find((hit) => hit.wallId === 'H:2:0')?.arrivedAtMs
    ).toBe(540);
    expect(snapshot.imprints.some((hit) => hit.wallId === 'H:3:2')).toBe(false);
    game.sendEcho();
    expect(game.getSnapshot()).toBe(snapshot);
    now = 600;
    game.sendEcho();
    now = 900;
    game.sendEcho();
    expect(
      game.getSnapshot().imprints.find((hit) => hit.wallId === 'H:3:2')
        ?.arrivedAtMs
    ).toBe(1380);
    now = 10000;
    game.advance(now);
    expect(game.getSnapshot().pulses).toEqual([]);
    expect(game.getSnapshot().imprints.length).toBeGreaterThan(0);
    game.reset();
    expect(game.getSnapshot().imprints).toEqual([]);
    expect(game.getSnapshot().mirrors).toEqual([]);
    game.sendEcho();
    expect(game.getSnapshot().imprints).toEqual([]);
  });
});

describe('final mirror-cell mechanic', () => {
  it('implements all eight direction transforms in both maze representations', () => {
    const expected: Record<'/' | '\\', Record<Direction, Direction>> = {
      '/': { N: 'E', E: 'N', S: 'W', W: 'S' },
      '\\': { N: 'W', W: 'N', S: 'E', E: 'S' },
    };
    const origins = {
      N: { x: 2, y: 3 },
      E: { x: 1, y: 2 },
      S: { x: 2, y: 1 },
      W: { x: 3, y: 2 },
    };
    for (const orientation of ['/', '\\'] as const)
      for (const direction of ['N', 'E', 'S', 'W'] as const) {
        const legacy = testMaze(5, 5, [], { 'C:2:2': orientation });
        for (const maze of [legacy, toCompactMaze(legacy)]) {
          const trace = traceSonar(maze, origins[direction], 2);
          expect(
            trace.reflectedSegments.find(
              (s) => s.cell.x === 2 && s.cell.y === 2
            )
          ).toEqual({
            cell: { x: 2, y: 2 },
            direction: expected[orientation][direction],
            distanceUnits: 1,
            lane: 8,
            turn: { orientation, x: 8, y: 8 },
          });
          expect(
            trace.reflectedSegments.every((s) => s.distanceUnits <= 2)
          ).toBe(true);
        }
      }
  });
  it('keeps one turn per trace even when the reflected leg meets another mirror', () => {
    const maze = toCompactMaze(
      testMaze(5, 5, [], { 'C:2:2': '\\', 'C:2:3': '/' })
    );
    const trace = traceSonar(maze, { x: 1, y: 2 }, 20);
    const later = trace.reflectedSegments.find(
      (s) => s.cell.x === 2 && s.cell.y === 3
    );
    expect(later?.direction).toBe('S');
    expect(later?.turn).toBeUndefined();
    expect(trace.reflectedSegments.length).toBeLessThanOrEqual(4 * 21);
    expect(traceSonar(maze, { x: 1, y: 2 }, 20)).toEqual(trace);
  });
  it.each([
    {
      walls: ['H:2:2', 'V:2:2'],
      orientation: '/',
      x: 3,
      y: 3,
      origin: { x: 3, y: 2 },
      direction: 'S',
    },
    {
      walls: ['H:2:2', 'V:3:2'],
      orientation: '\\',
      x: 13,
      y: 3,
      origin: { x: 1, y: 2 },
      direction: 'S',
    },
    {
      walls: ['H:2:3', 'V:3:2'],
      orientation: '/',
      x: 13,
      y: 13,
      origin: { x: 2, y: 1 },
      direction: 'W',
    },
    {
      walls: ['H:2:3', 'V:2:2'],
      orientation: '\\',
      x: 3,
      y: 13,
      origin: { x: 2, y: 1 },
      direction: 'E',
    },
  ] as const)(
    'anchors the reflected leg to the closed corner at $x,$y',
    ({ walls, orientation, x, y, origin, direction }) => {
      const legacy = testMaze(5, 5, walls, { 'C:2:2': orientation });
      for (const maze of [legacy, toCompactMaze(legacy)]) {
        const leg = traceSonar(maze, origin, 2).reflectedSegments;
        expect(leg).toHaveLength(2);
        expect(leg[0]).toEqual({
          cell: { x: 2, y: 2 },
          direction,
          distanceUnits: 1,
          lane: direction === 'S' ? x : y,
          turn: { orientation, x, y },
        });
        expect(leg[1]?.lane).toBe(leg[0]?.lane);
        expect(leg[1]?.turn).toBeUndefined();
        expect(traceSonar(maze, { x: 2, y: 2 }, 2).reflectedSegments).toEqual(
          []
        );
      }
    }
  );
  it('preserves movement topology while the fixture reveals around its corner', () => {
    const maze = createMirrorMaze();
    const reflected = traceSonar(maze, maze.start, 6);
    const direct = traceSonar({ ...maze, mirrorCells: {} }, maze.start, 6);
    expect(
      reflected.wallArrivalData.some(
        (h) => h.wallId === 'H:3:2' && h.distanceUnits === 4
      )
    ).toBe(true);
    expect(direct.wallArrivalData.some((h) => h.wallId === 'H:3:2')).toBe(
      false
    );
    let now = 0;
    const game = new GameController(toCompactMaze(maze), () => now);
    for (const d of [
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
    ] as const) {
      game.move(d);
      now += 150;
    }
    expect(game.getSnapshot().phase).toBe('won');
  });
});
