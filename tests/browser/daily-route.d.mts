import type { SerializedMaze } from '../../src/shared/challenge/dailyChallenge';

export function keysToExit(
  maze: SerializedMaze
): Array<'ArrowUp' | 'ArrowRight' | 'ArrowDown' | 'ArrowLeft'>;
