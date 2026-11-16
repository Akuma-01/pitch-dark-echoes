import { gameConfig } from '../../shared/config/gameConfig';
import { simulateMove } from '../../shared/movement/simulateMove';
import { traceSonar } from '../../shared/sonar/traceSonar';
import { isExpanding, pulseLifetimeMs, type Pulse } from './sonarVisibility';
import type {
  CellPosition,
  Direction,
  MazeDefinition,
} from '../../shared/types/maze';

export type GameSnapshot = Readonly<{
  position: CellPosition;
  steps: number;
  attempts: number;
  feedback: 'ready' | 'moved' | 'collision' | 'won' | 'echoSent';
  pulseCount: number;
  pulses: readonly Pulse[];
  expanding: boolean;
  phase: 'playing' | 'won';
}>;

export class GameController {
  private lastAttempt = -Infinity;
  private lastPulse = -Infinity;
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
      pulseCount: 0,
      pulses: [],
      expanding: false,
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
    const delay = this.snapshot.pulses.some((pulse) => isExpanding(pulse, now))
      ? Math.ceil(
          (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
        )
      : gameConfig.moveCooldownMs;
    if (this.snapshot.phase === 'won' || now - this.lastAttempt < delay) return;
    this.lastAttempt = now;
    const result = simulateMove(this.maze, this.snapshot.position, direction);
    this.snapshot = {
      ...this.snapshot,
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
  sendEcho(): boolean {
    const now = this.now();
    if (
      this.snapshot.phase === 'won' ||
      now - this.lastPulse < gameConfig.sonarCooldownMs
    )
      return false;
    this.lastPulse = now;
    const origin = { ...this.snapshot.position };
    const pulse: Pulse = {
      number: this.snapshot.pulseCount + 1,
      origin,
      startedAtMs: now,
      result: traceSonar(this.maze, origin, gameConfig.sonarRangeCells),
    };
    this.snapshot = {
      ...this.snapshot,
      pulseCount: pulse.number,
      expanding: true,
      feedback: 'echoSent',
      pulses: [
        ...this.snapshot.pulses.filter(
          (p) => now < p.startedAtMs + pulseLifetimeMs
        ),
        pulse,
      ],
    };
    this.listeners.forEach((listener) => listener());
    return true;
  }
  advance(now: number): void {
    const pulses = this.snapshot.pulses.filter(
      (p) => now < p.startedAtMs + pulseLifetimeMs
    );
    const expanding = pulses.some((p) => isExpanding(p, now));
    // Only lifecycle boundaries notify React; wall fades stay in Canvas.
    if (
      pulses.length === this.snapshot.pulses.length &&
      expanding === this.snapshot.expanding
    )
      return;
    this.snapshot = { ...this.snapshot, pulses, expanding };
    this.listeners.forEach((listener) => listener());
  }
  reset(): void {
    this.lastAttempt = -Infinity;
    this.lastPulse = -Infinity;
    this.snapshot = this.initial();
    this.listeners.forEach((listener) => listener());
  }
}
