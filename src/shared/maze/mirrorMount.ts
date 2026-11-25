import {
  NORTH,
  EAST,
  SOUTH,
  WEST,
  edgeAt,
  mirrorAt,
  wallBits,
  type Maze,
} from './compactMaze';
import { directions } from './mazeIds';
import type { CellPosition } from '../types/maze';

// The point where the trace turns, in sixteenths of a cell from its top left.
export const mirrorCellUnits = 16;
export type MirrorMount = Readonly<{
  orientation: '/' | '\\';
  x: number;
  y: number;
}>;
const corners: Readonly<Partial<Record<number, MirrorMount>>> = {
  [NORTH | WEST]: { orientation: '/', x: 3, y: 3 },
  [NORTH | EAST]: { orientation: '\\', x: 13, y: 3 },
  [SOUTH | EAST]: { orientation: '/', x: 13, y: 13 },
  [SOUTH | WEST]: { orientation: '\\', x: 3, y: 13 },
};
const centred: Record<MirrorMount['orientation'], MirrorMount> = {
  '/': { orientation: '/', x: 8, y: 8 },
  '\\': { orientation: '\\', x: 8, y: 8 },
};
export function cornerMirror(value: number) {
  return corners[value & 15];
}
export function mirrorMountAt(
  maze: Maze,
  cell: CellPosition
): MirrorMount | undefined {
  const orientation = mirrorAt(maze, cell);
  if (!orientation) return undefined;
  let walls = 0;
  if ('cells' in maze) walls = maze.cells[cell.y * maze.width + cell.x]!;
  else
    for (const direction of directions)
      if (edgeAt(maze, cell, direction)) walls |= wallBits[direction];
  const corner = cornerMirror(walls);
  // Hand-authored fixtures can contain freestanding mirrors.
  return corner?.orientation === orientation ? corner : centred[orientation];
}
