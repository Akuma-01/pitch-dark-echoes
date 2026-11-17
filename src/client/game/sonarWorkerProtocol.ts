import type { CompactMaze } from '../../shared/maze/compactMaze';
import { validateCompactMaze } from '../../shared/maze/compactMaze';
import { traceSonar, type SonarResult } from '../../shared/sonar/traceSonar';
import type { CellPosition } from '../../shared/types/maze';

export type SonarRequest =
  | { type: 'init'; maze: CompactMaze }
  | { type: 'trace'; id: number; origin: CellPosition; range: number };
export type SonarReply = { id: number; result: SonarResult };

export function createSonarHandler() {
  let maze: CompactMaze | undefined;
  return (message: SonarRequest): SonarReply | undefined => {
    if (message.type === 'init') {
      validateCompactMaze(message.maze);
      maze = message.maze;
      return;
    }
    if (!maze) throw new Error('Sonar worker requires a maze.');
    return {
      id: message.id,
      result: traceSonar(maze, message.origin, message.range),
    };
  };
}
