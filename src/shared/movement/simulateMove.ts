import { cellId, offsets, wallId } from '../maze/mazeIds';
import type { CellPosition, Direction, MazeDefinition } from '../types/maze';

export type MoveResult = Readonly<{
  position: CellPosition;
  collision: boolean;
  attemptedEdgeId: string;
  reachedExit: boolean;
}>;

export function simulateMove(
  maze: MazeDefinition,
  position: CellPosition,
  direction: Direction
): MoveResult {
  const offset = offsets[direction];
  const next = { x: position.x + offset.x, y: position.y + offset.y };
  const edges = maze.cellEdges[cellId(position)];
  const collision =
    !edges ||
    edges[direction] !== null ||
    next.x < 0 ||
    next.y < 0 ||
    next.x >= maze.width ||
    next.y >= maze.height;
  const result = collision ? position : next;
  return {
    position: result,
    collision,
    attemptedEdgeId: wallId(position, direction),
    reachedExit: result.x === maze.exit.x && result.y === maze.exit.y,
  };
}
