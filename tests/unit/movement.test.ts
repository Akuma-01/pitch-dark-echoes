import { describe, expect, it } from 'vitest';
import { createFixedMaze } from '../../src/shared/maze/fixedMaze';
import {
  cellId,
  directions,
  offsets,
  wallId,
} from '../../src/shared/maze/mazeIds';
import { simulateMove } from '../../src/shared/movement/simulateMove';
import type { CellPosition } from '../../src/shared/types/maze';

describe('fixed maze and shared movement', () => {
  const maze = createFixedMaze();
  it('moves through a passage without mutating its inputs', () => {
    const before = JSON.stringify(maze);
    expect(simulateMove(maze, maze.start, 'E')).toEqual({
      position: { x: 1, y: 0 },
      collision: false,
      attemptedEdgeId: 'V:1:0',
      reachedExit: false,
    });
    expect(maze.start).toEqual({ x: 0, y: 0 });
    expect(JSON.stringify(maze)).toBe(before);
  });
  it('blocks an internal wall in both directions', () => {
    const left = simulateMove(maze, { x: 0, y: 1 }, 'E');
    const right = simulateMove(maze, { x: 1, y: 1 }, 'W');
    expect(left.collision).toBe(true);
    expect(right.collision).toBe(true);
    expect(left.position).toEqual({ x: 0, y: 1 });
    expect(right.position).toEqual({ x: 1, y: 1 });
    expect(left.attemptedEdgeId).toBe(right.attemptedEdgeId);
  });
  it('keeps boundaries blocking even if their edge data is missing a wall', () => {
    const broken = {
      ...maze,
      cellEdges: {
        ...maze.cellEdges,
        'C:0:0': { N: null, E: null, S: null, W: null },
      },
    };
    expect(simulateMove(broken, maze.start, 'N').collision).toBe(true);
    expect(simulateMove(broken, maze.start, 'W').collision).toBe(true);
    for (let x = 0; x < maze.width; x++) {
      expect(simulateMove(maze, { x, y: 0 }, 'N').collision).toBe(true);
      expect(simulateMove(maze, { x, y: maze.height - 1 }, 'S').collision).toBe(
        true
      );
    }
    for (let y = 0; y < maze.height; y++) {
      expect(simulateMove(maze, { x: 0, y }, 'W').collision).toBe(true);
      expect(simulateMove(maze, { x: maze.width - 1, y }, 'E').collision).toBe(
        true
      );
    }
  });
  it('uses a single wall ID for every shared physical edge', () => {
    for (let y = 0; y < maze.height; y++)
      for (let x = 0; x < maze.width; x++) {
        if (x + 1 < maze.width) {
          expect(wallId({ x, y }, 'E')).toBe(wallId({ x: x + 1, y }, 'W'));
          expect(maze.cellEdges[cellId({ x, y })]!.E).toBe(
            maze.cellEdges[cellId({ x: x + 1, y })]!.W
          );
        }
        if (y + 1 < maze.height) {
          expect(wallId({ x, y }, 'S')).toBe(wallId({ x, y: y + 1 }, 'N'));
          expect(maze.cellEdges[cellId({ x, y })]!.S).toBe(
            maze.cellEdges[cellId({ x, y: y + 1 })]!.N
          );
        }
      }
  });
  it('reaches every cell and the exit by legal moves', () => {
    const queue: CellPosition[] = [maze.start];
    const seen = new Set([cellId(maze.start)]);
    while (queue.length) {
      const position = queue.shift()!;
      for (const direction of directions) {
        const result = simulateMove(maze, position, direction);
        if (result.collision || seen.has(cellId(result.position))) continue;
        expect(result.position).toEqual({
          x: position.x + offsets[direction].x,
          y: position.y + offsets[direction].y,
        });
        seen.add(cellId(result.position));
        queue.push(result.position);
      }
    }
    expect(seen.size).toBe(maze.width * maze.height);
    expect(seen.has(cellId(maze.exit))).toBe(true);
  });
  it('reports exit only at the exit cell', () => {
    expect(simulateMove(maze, { x: 5, y: 4 }, 'S').reachedExit).toBe(true);
    expect(simulateMove(maze, maze.start, 'E').reachedExit).toBe(false);
  });
});
