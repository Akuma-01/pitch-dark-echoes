import { cellId, directions, offsets } from '../maze/mazeIds';
import type { CellPosition, Direction } from '../types/maze';
import { edgeAt, hasCell, type Maze } from '../maze/compactMaze';
import {
  mirrorCellUnits,
  mirrorMountAt,
  type MirrorMount,
} from '../maze/mirrorMount';

const perpendicular: Record<Direction, readonly Direction[]> = {
  N: ['W', 'E'],
  E: ['N', 'S'],
  S: ['W', 'E'],
  W: ['N', 'S'],
};
const turns: Record<'/' | '\\', Record<Direction, Direction>> = {
  '/': { E: 'N', N: 'E', W: 'S', S: 'W' },
  '\\': { E: 'S', S: 'E', W: 'N', N: 'W' },
};
export type WallArrival = Readonly<{
  wallId: string;
  distanceUnits: number;
  arrivalStep: number;
}>;
type ReflectedSegment = Readonly<{
  cell: CellPosition;
  direction: Direction;
  distanceUnits: number;
  turn?: MirrorMount;
  // Perpendicular offset of the outgoing ray, in mirrorCellUnits.
  lane: number;
}>;
export type SonarResult = Readonly<{
  wallArrivalData: readonly WallArrival[];
  reflectedSegments: readonly ReflectedSegment[];
}>;

export function traceSonar(
  maze: Maze,
  origin: CellPosition,
  rangeCells: number
): SonarResult {
  if (
    !Number.isSafeInteger(rangeCells) ||
    rangeCells < 0 ||
    !hasCell(maze, origin) ||
    edgeAt(maze, origin, 'N') === undefined
  ) {
    throw new Error(
      'Sonar requires an existing origin and a nonnegative integer range.'
    );
  }
  const hits = new Map<string, number>();
  const reflectedSegments: ReflectedSegment[] = [];
  const detect = (id: string | null | undefined, distance: number) => {
    if (id && ('cells' in maze || maze.walls[id]))
      hits.set(id, Math.min(distance, hits.get(id) ?? distance));
  };
  for (const initialDirection of directions) {
    let direction = initialDirection;
    let cell = { ...origin };
    let reflected = false;
    let lane = mirrorCellUnits / 2;
    const visited = new Set<string>();
    for (let step = 0; step <= rangeCells; step++) {
      const id = cellId(cell);
      // A mirror turns an entering trace, never one launched from its own cell.
      const turn =
        step > 0 && !reflected ? mirrorMountAt(maze, cell) : undefined;
      if (turn) {
        direction = turns[turn.orientation][direction];
        lane = offsets[direction].x === 0 ? turn.x : turn.y;
        reflected = true;
      }
      const visit = `${id}:${direction}`;
      if (visited.has(visit)) break;
      visited.add(visit);
      if (edgeAt(maze, cell, direction) === undefined) break;
      if (reflected)
        reflectedSegments.push({
          cell: { ...cell },
          direction,
          distanceUnits: step,
          lane,
          ...(turn && { turn }),
        });
      for (const side of perpendicular[direction])
        detect(edgeAt(maze, cell, side), step);
      const ahead = edgeAt(maze, cell, direction);
      if (ahead) {
        detect(ahead, step);
        break;
      }
      if (step === rangeCells) break;
      const delta = offsets[direction];
      cell = { x: cell.x + delta.x, y: cell.y + delta.y };
    }
  }
  return {
    wallArrivalData: [...hits]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([wallId, distanceUnits]) => ({
        wallId,
        distanceUnits,
        arrivalStep: distanceUnits,
      })),
    reflectedSegments,
  };
}
