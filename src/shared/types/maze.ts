import type { Difficulty } from '../config/gameConfig';
export type Direction = 'N' | 'E' | 'S' | 'W';
export type CellPosition = Readonly<{ x: number; y: number }>;
export type WallSegment = Readonly<{ id: string; material: 'solid' }>;
export type RulesVersion = 1 | 2 | 3 | 4 | 5;
export type MazeDefinition = Readonly<{
  challengeId: string;
  generatorVersion: number;
  // Daily puzzles published before rules v2 have no version field.
  difficulty?: Difficulty;
  rulesVersion?: RulesVersion;
  width: number;
  height: number;
  start: CellPosition;
  exit: CellPosition;
  walls: Readonly<Record<string, WallSegment>>;
  mirrorCells: Readonly<Record<string, '/' | '\\'>>;
  cellEdges: Readonly<
    Record<string, Readonly<Record<Direction, string | null>>>
  >;
}>;
