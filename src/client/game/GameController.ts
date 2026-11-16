import { gameConfig } from '../../shared/config/gameConfig';
import { simulateMove } from '../../shared/movement/simulateMove';
import type {
  CellPosition,
  Direction,
  MazeDefinition,
} from '../../shared/types/maze';

export type GameSnapshot = Readonly<{
  position: CellPosition;
  steps: number;
  attempts: number;
  feedback: 'ready' | 'moved' | 'collision' | 'won';
  phase: 'playing' | 'won';
}>;

export class GameController {
  private lastAttempt = -Infinity;
  private snapshot: GameSnapshot;
  private listeners = new Set<() => void>();

  constructor(
    readonly maze: MazeDefinition,
    private readonly now: () => number
  ) {
    this.snapshot = this.initial();
  }
  private initial(): GameSnapshot {
    return {
      position: this.maze.start,
      steps: 0,
      attempts: 0,
      feedback: 'ready',
      phase: 'playing',
    };
  }
  getSnapshot = (): GameSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  move(direction: Direction): void {
    const now = this.now();
    if (
      this.snapshot.phase === 'won' ||
      now - this.lastAttempt < gameConfig.moveCooldownMs
    )
      return;
    this.lastAttempt = now;
    const result = simulateMove(this.maze, this.snapshot.position, direction);
    this.snapshot = {
      position: result.position,
      steps: this.snapshot.steps + (result.collision ? 0 : 1),
      attempts: this.snapshot.attempts + 1,
      feedback: result.reachedExit
        ? 'won'
        : result.collision
          ? 'collision'
          : 'moved',
      phase: result.reachedExit ? 'won' : 'playing',
    };
    this.listeners.forEach((listener) => listener());
  }
  reset(): void {
    this.lastAttempt = -Infinity;
    this.snapshot = this.initial();
    this.listeners.forEach((listener) => listener());
  }
}
