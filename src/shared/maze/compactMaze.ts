import { isDifficulty, dailyV2, gameConfig } from '../config/gameConfig';
import { cellId, directions, offsets, wallId } from './mazeIds';
import type {
  CellPosition,
  Direction,
  MazeDefinition,
  WallSegment,
} from '../types/maze';

export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;
export const MIRROR_FORWARD = 16;
export const MIRROR_BACKWARD = 32;
export const wallBits: Readonly<Record<Direction, number>> = {
  N: NORTH,
  E: EAST,
  S: SOUTH,
  W: WEST,
};
const opposite: Readonly<Record<Direction, Direction>> = {
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E',
};
type Metadata = Pick<
  MazeDefinition,
  | 'challengeId'
  | 'generatorVersion'
  | 'rulesVersion'
  | 'difficulty'
  | 'width'
  | 'height'
  | 'start'
  | 'exit'
>;
export type CompactMaze = Readonly<Metadata & { cells: Uint8Array }>;
export type Maze = MazeDefinition | CompactMaze;

export function hasCell(
  maze: Pick<Metadata, 'width' | 'height'>,
  cell: CellPosition
): boolean {
  return (
    Number.isSafeInteger(cell.x) &&
    Number.isSafeInteger(cell.y) &&
    cell.x >= 0 &&
    cell.y >= 0 &&
    cell.x < maze.width &&
    cell.y < maze.height
  );
}
export function cellIndex(
  maze: Pick<Metadata, 'width' | 'height'>,
  cell: CellPosition
): number {
  if (!hasCell(maze, cell)) throw new Error('Cell is outside the maze.');
  return cell.y * maze.width + cell.x;
}
function metadata(maze: Maze): Metadata {
  return {
    challengeId: maze.challengeId,
    generatorVersion: maze.generatorVersion,
    ...(maze.rulesVersion === undefined
      ? {}
      : { rulesVersion: maze.rulesVersion }),
    ...(maze.difficulty ? { difficulty: maze.difficulty } : {}),
    width: maze.width,
    height: maze.height,
    start: { ...maze.start },
    exit: { ...maze.exit },
  };
}
export function edgeAt(
  maze: Maze,
  cell: CellPosition,
  direction: Direction
): string | null | undefined {
  if (!('cells' in maze)) return maze.cellEdges[cellId(cell)]?.[direction];
  if (!hasCell(maze, cell)) return undefined;
  return maze.cells[cell.y * maze.width + cell.x]! & wallBits[direction]
    ? wallId(cell, direction)
    : null;
}
export function mirrorAt(
  maze: Maze,
  cell: CellPosition
): '/' | '\\' | undefined {
  if (!('cells' in maze)) return maze.mirrorCells[cellId(cell)];
  const value = maze.cells[cell.y * maze.width + cell.x] ?? 0;
  return value & MIRROR_FORWARD
    ? '/'
    : value & MIRROR_BACKWARD
      ? '\\'
      : undefined;
}
export function validateCompactMaze(maze: CompactMaze): void {
  if (
    maze.rulesVersion !== undefined &&
    maze.rulesVersion !== 1 &&
    maze.rulesVersion !== 2 &&
    maze.rulesVersion !== 3 &&
    maze.rulesVersion !== 4 &&
    maze.rulesVersion !== 5
  )
    throw new Error('Unsupported maze rules version.');
  if (maze.rulesVersion === 4) {
    if (
      maze.generatorVersion !== 2 ||
      !isDifficulty(maze.difficulty) ||
      maze.width !== dailyV2.profiles[maze.difficulty].width ||
      maze.height !== dailyV2.profiles[maze.difficulty].height
    )
      throw new Error('Invalid maze difficulty profile.');
  } else if (maze.rulesVersion === 5) {
    if (
      maze.difficulty !== undefined ||
      maze.generatorVersion !== 1 ||
      maze.width !== gameConfig.reunionV1.width ||
      maze.height !== gameConfig.reunionV1.height
    )
      throw new Error('Invalid reunion maze profile.');
  } else if (maze.difficulty !== undefined || maze.generatorVersion === 2) {
    throw new Error('Unexpected maze difficulty revision.');
  }
  const size = maze.width * maze.height;
  if (
    !Number.isSafeInteger(maze.width) ||
    !Number.isSafeInteger(maze.height) ||
    maze.width <= 0 ||
    maze.height <= 0 ||
    !Number.isSafeInteger(size) ||
    !(maze.cells instanceof Uint8Array) ||
    maze.cells.length !== size ||
    !hasCell(maze, maze.start) ||
    !hasCell(maze, maze.exit)
  )
    throw new Error('Invalid packed maze dimensions.');
  for (let y = 0; y < maze.height; y++)
    for (let x = 0; x < maze.width; x++) {
      const value = maze.cells[y * maze.width + x]!;
      if (value & ~63 || (value & 48) === 48)
        throw new Error('Invalid packed maze flags.');
      for (const direction of directions) {
        const delta = offsets[direction];
        const next = { x: x + delta.x, y: y + delta.y };
        const blocked = Boolean(value & wallBits[direction]);
        if (!hasCell(maze, next)) {
          if (!blocked) throw new Error('Maze boundaries must be closed.');
        } else if (
          blocked !==
          Boolean(
            maze.cells[next.y * maze.width + next.x]! &
            wallBits[opposite[direction]]
          )
        ) {
          throw new Error('Adjacent wall flags disagree.');
        }
      }
    }
}
export function setWall(
  maze: CompactMaze,
  cell: CellPosition,
  direction: Direction,
  blocked: boolean
): void {
  const index = cellIndex(maze, cell);
  const delta = offsets[direction];
  const next = { x: cell.x + delta.x, y: cell.y + delta.y };
  if (!hasCell(maze, next) && !blocked)
    throw new Error('Cannot open a maze boundary.');
  const write = (i: number, bit: number) => {
    maze.cells[i] = blocked ? maze.cells[i]! | bit : maze.cells[i]! & ~bit;
  };
  write(index, wallBits[direction]);
  if (hasCell(maze, next))
    write(cellIndex(maze, next), wallBits[opposite[direction]]);
}
export function toCompactMaze(maze: MazeDefinition): CompactMaze {
  const size = maze.width * maze.height;
  if (
    !Number.isSafeInteger(maze.width) ||
    !Number.isSafeInteger(maze.height) ||
    maze.width <= 0 ||
    maze.height <= 0 ||
    !Number.isSafeInteger(size)
  )
    throw new Error('Invalid maze dimensions.');
  const cells = new Uint8Array(size);
  const usedWalls = new Set<string>();
  for (let y = 0; y < maze.height; y++)
    for (let x = 0; x < maze.width; x++) {
      const edges = maze.cellEdges[cellId({ x, y })];
      if (!edges) throw new Error('Missing maze cell.');
      for (const direction of directions) {
        const id = edges[direction];
        if (id === null) continue;
        if (
          id !== wallId({ x, y }, direction) ||
          maze.walls[id]?.id !== id ||
          maze.walls[id]?.material !== 'solid'
        ) {
          throw new Error('Invalid canonical wall.');
        }
        usedWalls.add(id);
        cells[y * maze.width + x]! |= wallBits[direction];
      }
    }
  if (
    usedWalls.size !== Object.keys(maze.walls).length ||
    Object.keys(maze.cellEdges).length !== size
  ) {
    throw new Error('Maze contains unreferenced geometry.');
  }
  for (const [id, orientation] of Object.entries(maze.mirrorCells)) {
    const [prefix, x, y] = id.split(':');
    const cell = { x: Number(x), y: Number(y) };
    if (
      prefix !== 'C' ||
      cellId(cell) !== id ||
      !hasCell(maze, cell) ||
      (orientation !== '/' && orientation !== '\\')
    ) {
      throw new Error('Invalid mirror cell.');
    }
    cells[cellIndex(maze, cell)]! |=
      orientation === '/' ? MIRROR_FORWARD : MIRROR_BACKWARD;
  }
  const packed = { ...metadata(maze), cells };
  validateCompactMaze(packed);
  return packed;
}
export function fromCompactMaze(maze: CompactMaze): MazeDefinition {
  validateCompactMaze(maze);
  const walls: Record<string, WallSegment> = {};
  const cellEdges: Record<string, Record<Direction, string | null>> = {};
  const mirrorCells: Record<string, '/' | '\\'> = {};
  for (let y = 0; y < maze.height; y++)
    for (let x = 0; x < maze.width; x++) {
      const cell = { x, y };
      const edges = {} as Record<Direction, string | null>;
      for (const direction of directions) {
        const id = edgeAt(maze, cell, direction)!;
        edges[direction] = id;
        if (id) walls[id] = { id, material: 'solid' };
      }
      cellEdges[cellId(cell)] = edges;
      const mirror = mirrorAt(maze, cell);
      if (mirror) mirrorCells[cellId(cell)] = mirror;
    }
  return { ...metadata(maze), walls, cellEdges, mirrorCells };
}
