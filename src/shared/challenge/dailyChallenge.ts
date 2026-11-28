import { validateCompactMaze, type CompactMaze } from '../maze/compactMaze';

import type { Difficulty } from '../config/gameConfig';

export type DailyChallenge = Readonly<{
  id: string;
  utcDate: string;
  difficulty?: Difficulty;
  generatorVersion: number;
  title: string;
  modifier: 'standard' | 'mirrors';
  width: number;
  height: number;
  layoutHash: string;
}>;
export type SerializedMaze = Omit<CompactMaze, 'cells'> & {
  cells: readonly number[];
};
export type ChallengeResponse = {
  challenge: DailyChallenge;
  maze: SerializedMaze;
};
export function utcChallengeDate(now: Date): string {
  if (!Number.isFinite(now.getTime()))
    throw new Error('Invalid challenge date.');
  const date = now.toISOString().slice(0, 10);
  validateDate(date);
  return date;
}
export function validateDate(date: string): void {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date + 'T00:00:00.000Z')) ||
    new Date(date + 'T00:00:00.000Z').toISOString().slice(0, 10) !== date
  )
    throw new Error('Invalid UTC date.');
}
export function challengeId(date: string, version: number): string {
  validateDate(date);
  if (!Number.isSafeInteger(version) || version < 1)
    throw new Error('Invalid generator version.');
  return `${date}:v${version}`;
}
export function serializeMaze(maze: CompactMaze): SerializedMaze {
  return { ...maze, cells: Array.from(maze.cells) };
}
export function decodeMaze(maze: SerializedMaze): CompactMaze {
  if (
    !maze ||
    !Number.isSafeInteger(maze.width) ||
    !Number.isSafeInteger(maze.height) ||
    maze.width < 1 ||
    maze.height < 1 ||
    maze.width > 64 ||
    maze.height > 64 ||
    !Array.isArray(maze.cells) ||
    maze.cells.length !== maze.width * maze.height ||
    maze.cells.some((v) => !Number.isInteger(v) || v < 0 || v > 63)
  )
    throw new Error('Invalid maze payload.');
  const result = { ...maze, cells: Uint8Array.from(maze.cells) };
  validateCompactMaze(result);
  return result;
}
