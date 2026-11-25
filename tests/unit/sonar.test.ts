import { describe, expect, it } from 'vitest';
import { traceSonar } from '../../src/shared/sonar/traceSonar';
import { testMaze } from '../helpers/maze';

describe('integer cardinal sonar', () => {
  it('detects corridor sides at their integer arrival steps and stops at range', () => {
    const result = traceSonar(testMaze(5, 1), { x: 0, y: 0 }, 2);
    expect(result.wallArrivalData).toContainEqual({
      wallId: 'H:2:0',
      distanceUnits: 2,
      arrivalStep: 2,
    });
    expect(result.wallArrivalData.some((hit) => hit.wallId === 'H:3:0')).toBe(
      false
    );
    expect(result.wallArrivalData.some((hit) => hit.wallId === 'V:5:0')).toBe(
      false
    );
  });
  it('ends at a solid wall without exposing the corridor behind it', () => {
    const hits = traceSonar(
      testMaze(5, 1, ['V:2:0']),
      { x: 0, y: 0 },
      6
    ).wallArrivalData;
    expect(hits).toContainEqual({
      wallId: 'V:2:0',
      distanceUnits: 1,
      arrivalStep: 1,
    });
    expect(
      hits.some((hit) => hit.wallId === 'H:2:0' || hit.wallId === 'V:5:0')
    ).toBe(false);
  });
  it('leaves a junction opening absent and does not turn around the corner', () => {
    const maze = testMaze(3, 2, ['H:0:1', 'H:2:1']);
    const hits = traceSonar(maze, { x: 0, y: 0 }, 5).wallArrivalData.map(
      (hit) => hit.wallId
    );
    expect(hits).toContain('H:2:1');
    expect(hits).not.toContain('H:1:1');
    expect(hits).not.toContain('H:1:2');
  });
  it('deduplicates origin/dead-end walls and keeps the nearest arrival', () => {
    const hits = traceSonar(testMaze(1, 1), { x: 0, y: 0 }, 6).wallArrivalData;
    expect(hits).toHaveLength(4);
    expect(new Set(hits.map((hit) => hit.wallId)).size).toBe(4);
    expect(hits.every((hit) => hit.arrivalStep === 0)).toBe(true);
  });
  it('is deterministic, integer-only in its output, and does not mutate the maze', () => {
    const maze = testMaze(4, 3, ['V:2:1'], { 'C:1:1': '/' });
    const before = JSON.stringify(maze);
    const first = traceSonar(maze, { x: 0, y: 1 }, 6);
    expect(traceSonar(maze, { x: 0, y: 1 }, 6)).toEqual(first);
    expect(
      first.wallArrivalData.every((hit) => Number.isInteger(hit.distanceUnits))
    ).toBe(true);
    expect(new Set(first.wallArrivalData.map((hit) => hit.wallId)).size).toBe(
      first.wallArrivalData.length
    );
    expect(JSON.stringify(maze)).toBe(before);
  });
  it('rejects noninteger range and an origin outside the maze', () => {
    expect(() => traceSonar(testMaze(1, 1), { x: 0, y: 0 }, 1.5)).toThrow();
    expect(() => traceSonar(testMaze(1, 1), { x: -1, y: 0 }, 2)).toThrow();
  });
});

describe('mirror-cell experiment', () => {
  it.each([
    ['/', { x: 0, y: 1 }, 'N'],
    ['/', { x: 1, y: 2 }, 'E'],
    ['/', { x: 2, y: 1 }, 'S'],
    ['/', { x: 1, y: 0 }, 'W'],
    ['\\', { x: 0, y: 1 }, 'S'],
    ['\\', { x: 1, y: 0 }, 'E'],
    ['\\', { x: 2, y: 1 }, 'N'],
    ['\\', { x: 1, y: 2 }, 'W'],
  ] as const)(
    'turns %s from %j toward %s',
    (orientation, origin, direction) => {
      const result = traceSonar(
        testMaze(3, 3, [], { 'C:1:1': orientation }),
        origin,
        1
      );
      expect(result.reflectedSegments).toContainEqual({
        cell: { x: 1, y: 1 },
        direction,
        distanceUnits: 1,
        lane: 8,
        turn: { orientation, x: 8, y: 8 },
      });
    }
  );
  it('reveals previously hidden geometry using only remaining range', () => {
    const plain = testMaze(3, 3);
    const mirror = { ...plain, mirrorCells: { 'C:1:1': '/' as const } };
    const origin = { x: 0, y: 1 };
    const ids = (maze: typeof plain, range: number) =>
      traceSonar(maze, origin, range).wallArrivalData.map((hit) => hit.wallId);
    expect(ids(plain, 3)).not.toContain('H:1:0');
    expect(ids(mirror, 1)).not.toContain('H:1:0');
    expect(ids(mirror, 2)).toContain('H:1:0');
  });
  it('ignores later mirrors on the same trace and terminates with a large range', () => {
    const result = traceSonar(
      testMaze(3, 3, [], { 'C:1:1': '/', 'C:1:0': '\\' }),
      { x: 0, y: 1 },
      1000
    );
    expect(result.wallArrivalData).toContainEqual({
      wallId: 'H:1:0',
      distanceUnits: 2,
      arrivalStep: 2,
    });
    expect(result.reflectedSegments.length).toBeLessThan(10);
  });
});
