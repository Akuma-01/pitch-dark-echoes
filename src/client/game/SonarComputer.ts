import { toCompactMaze, type Maze } from '../../shared/maze/compactMaze';
import { gameplayRules } from '../../shared/config/gameConfig';
import { traceSonar, type SonarResult } from '../../shared/sonar/traceSonar';
import type { CellPosition } from '../../shared/types/maze';
import type { SonarReply, SonarRequest } from './sonarWorkerProtocol';

export interface SonarWorkerPort {
  onmessage: ((event: MessageEvent<SonarReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: SonarRequest): void;
  terminate(): void;
}

export class SonarComputer {
  private worker: SonarWorkerPort | undefined;
  private desired: CellPosition | undefined;
  private pending: { id: number; origin: CellPosition } | undefined;
  private cached: { origin: CellPosition; result: SonarResult } | undefined;
  private sequence = 0;
  private readonly range: number;
  constructor(
    private readonly maze: Maze,
    create: () => SonarWorkerPort = () =>
      new Worker(new URL('./sonar.worker.ts', import.meta.url), {
        type: 'module',
      })
  ) {
    this.range = gameplayRules(maze).sonarRangeCells;
    try {
      this.worker = create();
      this.worker.onmessage = (event) => {
        if (!this.pending || event.data.id !== this.pending.id) return;
        this.cached = {
          origin: this.pending.origin,
          result: event.data.result,
        };
        this.pending = undefined;
        if (this.desired) this.prepare(this.desired);
      };
      this.worker.onerror = () => this.dispose();
      this.worker.onmessageerror = () => this.dispose();
      // Structured cloning keeps the main thread's byte array attached.
      this.worker.postMessage({
        type: 'init',
        maze: 'cells' in maze ? maze : toCompactMaze(maze),
      });
    } catch {
      this.dispose();
    }
  }
  prepare(origin: CellPosition): void {
    this.desired = origin;
    if (!this.worker || this.pending || this.matches(origin)) return;
    this.pending = { id: ++this.sequence, origin: { ...origin } };
    try {
      this.worker.postMessage({
        type: 'trace',
        ...this.pending,
        range: this.range,
      });
    } catch {
      this.dispose();
    }
  }
  private matches(origin: CellPosition): boolean {
    return (
      this.cached?.origin.x === origin.x && this.cached.origin.y === origin.y
    );
  }
  trace(origin: CellPosition): SonarResult {
    // Never delay activation or step-zero reveals to await a worker.
    return this.matches(origin)
      ? this.cached!.result
      : traceSonar(this.maze, origin, this.range);
  }
  dispose(): void {
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.onmessageerror = null;
      this.worker.terminate();
    }
    this.worker = undefined;
    this.pending = undefined;
    this.cached = undefined;
    this.desired = undefined;
  }
}
