import { describe, expect, it } from 'vitest';
import {
  cellIndex,
  edgeAt,
  fromCompactMaze,
  mirrorAt,
  toCompactMaze,
  setWall,
  validateCompactMaze,
  NORTH,
  EAST,
  SOUTH,
  WEST,
  MIRROR_FORWARD,
  MIRROR_BACKWARD,
} from '../../src/shared/maze/compactMaze';
import { createFixedMaze } from '../../src/shared/maze/fixedMaze';
import { directions } from '../../src/shared/maze/mazeIds';
import { simulateMove } from '../../src/shared/movement/simulateMove';
import { traceSonar } from '../../src/shared/sonar/traceSonar';
import { testMaze } from '../helpers/maze';

describe('v4 packed maze compatibility', () => {
  it('uses the specified flags and row-major indexing', () => {
    expect([NORTH, EAST, SOUTH, WEST, MIRROR_FORWARD, MIRROR_BACKWARD]).toEqual(
      [1, 2, 4, 8, 16, 32]
    );
    const maze = toCompactMaze(testMaze(4, 3));
    expect(maze.cells).toBeInstanceOf(Uint8Array);
    expect(maze.cells.byteLength).toBe(12);
    expect(cellIndex(maze, { x: 2, y: 1 })).toBe(6);
    expect(maze.cells[0]).toBe(NORTH | WEST);
    for (const cell of [
      { x: -1, y: 0 },
      { x: 4, y: 0 },
      { x: 0, y: 3 },
      { x: 0.5, y: 0 },
    ])
      expect(() => cellIndex(maze, cell)).toThrow();
  });
  it('roundtrips all canonical edges, metadata, and both mirror orientations', () => {
    const maze = {
      ...createFixedMaze(),
      mirrorCells: { 'C:1:1': '/' as const, 'C:2:2': '\\' as const },
    };
    const packed = toCompactMaze(maze);
    expect(fromCompactMaze(packed)).toEqual(maze);
    expect(mirrorAt(packed, { x: 1, y: 1 })).toBe('/');
    expect(mirrorAt(packed, { x: 2, y: 2 })).toBe('\\');
    packed.cells[0] = 15;
    expect(maze.cellEdges['C:0:0']!.E).toBeNull();
  });
  it('writes both sides of an edge and preserves mirror bits', () => {
    const maze = toCompactMaze(testMaze(3, 3, [], { 'C:1:1': '/' }));
    setWall(maze, { x: 1, y: 1 }, 'E', true);
    expect(edgeAt(maze, { x: 1, y: 1 }, 'E')).toBe('V:2:1');
    expect(edgeAt(maze, { x: 2, y: 1 }, 'W')).toBe('V:2:1');
    expect(mirrorAt(maze, { x: 1, y: 1 })).toBe('/');
    setWall(maze, { x: 2, y: 1 }, 'W', false);
    expect(edgeAt(maze, { x: 1, y: 1 }, 'E')).toBeNull();
    expect(() => validateCompactMaze(maze)).not.toThrow();
    const before = maze.cells.slice();
    expect(() => setWall(maze, { x: 0, y: 0 }, 'W', false)).toThrow();
    expect(maze.cells).toEqual(before);
  });
  it('rejects inconsistent edges and invalid/ambiguous packed flags', () => {
    const maze = toCompactMaze(testMaze(2, 2));
    maze.cells[0]! |= EAST;
    expect(() => validateCompactMaze(maze)).toThrow('Adjacent');
    maze.cells[1]! |= WEST;
    expect(() => validateCompactMaze(maze)).not.toThrow();
    maze.cells[0]! |= MIRROR_FORWARD | MIRROR_BACKWARD;
    expect(() => validateCompactMaze(maze)).toThrow('flags');
    expect(() =>
      validateCompactMaze({ ...maze, cells: new Uint8Array(1) })
    ).toThrow();
    expect(() => toCompactMaze({ ...testMaze(2, 2), cellEdges: {} })).toThrow();
  });
  it('preserves every movement and sonar result over all fixture origins and ranges', () => {
    const fixtures = [
      createFixedMaze(),
      testMaze(1, 1),
      testMaze(5, 1, ['V:2:0']),
      testMaze(3, 3, [], { 'C:1:1': '/', 'C:1:0': '\\' }),
      testMaze(3, 2, ['H:0:1', 'H:2:1']),
    ];
    for (const legacy of fixtures) {
      const packed = toCompactMaze(legacy);
      for (let y = 0; y < legacy.height; y++)
        for (let x = 0; x < legacy.width; x++) {
          for (const direction of directions)
            expect(simulateMove(packed, { x, y }, direction)).toEqual(
              simulateMove(legacy, { x, y }, direction)
            );
          for (let range = 0; range <= 8; range++)
            expect(traceSonar(packed, { x, y }, range)).toEqual(
              traceSonar(legacy, { x, y }, range)
            );
        }
    }
  });
});
