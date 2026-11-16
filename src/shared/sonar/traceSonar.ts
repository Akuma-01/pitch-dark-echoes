import { cellId, directions, offsets } from '../maze/mazeIds';
import type { CellPosition, Direction, MazeDefinition } from '../types/maze';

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
export type SonarResult = Readonly<{
  wallArrivalData: readonly WallArrival[];
  reflectedSegments: readonly {
    cell: CellPosition;
    direction: Direction;
    distanceUnits: number;
  }[];
}>;

export function traceSonar(
  maze: MazeDefinition,
  origin: CellPosition,
  rangeCells: number
): SonarResult {
  if (
    !Number.isSafeInteger(rangeCells) ||
    rangeCells < 0 ||
    !maze.cellEdges[cellId(origin)]
  ) {
    throw new Error(
      'Sonar requires an existing origin and a nonnegative integer range.'
    );
  }
  const hits = new Map<string, number>();
  const reflectedSegments: {
    cell: CellPosition;
    direction: Direction;
    distanceUnits: number;
  }[] = [];
  const detect = (id: string | null | undefined, distance: number) => {
    if (id && maze.walls[id])
      hits.set(id, Math.min(distance, hits.get(id) ?? distance));
  };
  for (const initialDirection of directions) {
    let direction = initialDirection;
    let cell = { ...origin };
    let reflected = false;
    const visited = new Set<string>();
    for (let step = 0; step <= rangeCells; step++) {
      const id = cellId(cell);
      const mirror = maze.mirrorCells[id];
      // A mirror turns an entering trace, never one launched from its own cell.
      if (step > 0 && mirror && !reflected) {
        direction = turns[mirror][direction];
        reflected = true;
      }
      const visit = `${id}:${direction}`;
      if (visited.has(visit)) break;
      visited.add(visit);
      const edges = maze.cellEdges[id];
      if (!edges) break;
      if (reflected)
        reflectedSegments.push({
          cell: { ...cell },
          direction,
          distanceUnits: step,
        });
      for (const side of perpendicular[direction]) detect(edges[side], step);
      const ahead = edges[direction];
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
