import { gameConfig } from '../config/gameConfig';
import type { Direction, MazeDefinition, WallSegment } from '../types/maze';
import { cellId, directions, wallId } from './mazeIds';

// Hand-authored corridors keep the movement prototype independent of daily generation.
const corridors: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 2],
    [3, 3],
    [4, 3],
    [4, 4],
    [5, 4],
    [5, 5],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 2],
    [1, 3],
    [0, 3],
    [0, 4],
    [0, 5],
    [1, 5],
    [1, 4],
    [2, 4],
    [2, 5],
    [3, 5],
    [4, 5],
  ],
  [
    [1, 0],
    [2, 0],
    [3, 0],
    [3, 1],
    [4, 1],
    [4, 0],
    [5, 0],
    [5, 1],
    [5, 2],
    [4, 2],
    [4, 3],
  ],
  [
    [2, 2],
    [2, 3],
  ],
  [
    [3, 3],
    [3, 4],
  ],
  [
    [5, 2],
    [5, 3],
  ],
];

export function createFixedMaze(): MazeDefinition {
  const width = gameConfig.prototypeWidth;
  const height = gameConfig.prototypeHeight;
  const walls: Record<string, WallSegment> = {};
  const cellEdges: Record<string, Record<Direction, string | null>> = {};
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const position = { x, y };
      const edges = {} as Record<Direction, string | null>;
      for (const direction of directions) {
        const id = wallId(position, direction);
        walls[id] = { id, material: 'solid' };
        edges[direction] = id;
      }
      cellEdges[cellId(position)] = edges;
    }
  }
  for (const corridor of corridors) {
    for (let i = 1; i < corridor.length; i++) {
      const [x, y] = corridor[i - 1]!;
      const [nextX, nextY] = corridor[i]!;
      const direction: Direction =
        nextX > x ? 'E' : nextX < x ? 'W' : nextY > y ? 'S' : 'N';
      delete walls[wallId({ x, y }, direction)];
    }
  }
  for (const edges of Object.values(cellEdges)) {
    for (const direction of directions) {
      if (!walls[edges[direction]!]) edges[direction] = null;
    }
  }
  return {
    challengeId: 'prototype:movement-v1',
    generatorVersion: 0,
    width,
    height,
    start: { x: 0, y: 0 },
    exit: { x: 5, y: 5 },
    walls,
    mirrorCells: {},
    cellEdges,
  };
}
