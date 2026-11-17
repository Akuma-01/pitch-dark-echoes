import { offsets, wallId } from '../maze/mazeIds';
import type { CellPosition, Direction } from '../types/maze';
import { edgeAt, type Maze } from '../maze/compactMaze';

export type MoveResult = Readonly<{
  position: CellPosition;
  collision: boolean;
  attemptedEdgeId: string;
  reachedExit: boolean;
}>;

export function simulateMove(
  maze: Maze,
  position: CellPosition,
  direction: Direction
): MoveResult {
  const offset = offsets[direction];
  const next = { x: position.x + offset.x, y: position.y + offset.y };
  const collision =
    edgeAt(maze, position, direction) !== null ||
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
