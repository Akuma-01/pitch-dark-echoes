import type { Action, RleAction } from '../../shared/runs/actions';
import { replay } from '../../shared/runs/replay';
import {
  applyImprintPulse,
  emptyImprintHistory,
} from '../../shared/imprint/echoImprint';
import type { Maze } from '../../shared/maze/compactMaze';
import { mirrorMountAt, type MirrorMount } from '../../shared/maze/mirrorMount';
import { gameplayRules, gameConfig } from '../../shared/config/gameConfig';
import { simulateMove } from '../../shared/movement/simulateMove';
import { traceSonar } from '../../shared/sonar/traceSonar';
import type { SonarComputer } from './SonarComputer';
import { isExpanding, type Pulse } from './sonarVisibility';
import type { CellPosition, Direction } from '../../shared/types/maze';

export type VisualLocomotionState = Readonly<{
  position: CellPosition;
  walkDistance: number;
  moving: boolean;
  facingX: number;
}>;

export type GameSnapshot = Readonly<{
  imprints: readonly { wallId: string; arrivedAtMs: number }[];
  mirrors: readonly {
    position: CellPosition;
    mount: MirrorMount;
    arrivedAtMs: number;
  }[];
  position: CellPosition;
  step: { from: CellPosition; startedAtMs: number; durationMs: number } | null;
  steps: number;
  attempts: number;
  feedback: 'ready' | 'moved' | 'collision' | 'won' | 'echoSent';
  pulseCount: number;
  pulses: readonly Pulse[];
  expanding: boolean;
  phase: 'playing' | 'won';
}>;

export class GameController {
  private heldInputs = new Map<string | number, Direction>();
  private heldDirection: Direction | undefined;
  private vectorInputs = new Map<string | number, { x: number; y: number }>();
  private activeVector: { x: number; y: number } | undefined;
  private vectorAccumX = 0;
  private vectorAccumY = 0;
  get walkingInputActive(): boolean {
    return this.heldDirection !== undefined || this.activeVector !== undefined;
  }
  holdMovement(source: string | number, direction: Direction): void {
    if (
      this.snapshot.phase !== 'playing' ||
      this.heldInputs.get(source) === direction
    )
      return;
    this.heldInputs.delete(source);
    this.heldInputs.set(source, direction);
    this.heldDirection = direction;
    const before = this.snapshot;
    this.move(direction);
    // Wake the frame loop even when the first attempt falls inside a cooldown.
    if (this.snapshot === before && this.walkingInputActive)
      this.listeners.forEach((listener) => listener());
  }
  setVectorMovement(
    source: string | number,
    vector: { x: number; y: number } | null
  ): void {
    if (!vector || (vector.x === 0 && vector.y === 0)) {
      if (!this.vectorInputs.delete(source)) return;
      this.activeVector = undefined;
      for (const next of this.vectorInputs.values()) this.activeVector = next;
      if (!this.activeVector) {
        this.vectorAccumX = 0;
        this.vectorAccumY = 0;
      }
      return;
    }
    if (this.snapshot.phase !== 'playing') return;
    const mag = Math.hypot(vector.x, vector.y);
    if (!Number.isFinite(mag) || mag <= 0) return;
    const norm = { x: vector.x / mag, y: vector.y / mag };
    this.vectorInputs.delete(source);
    this.vectorInputs.set(source, norm);
    this.activeVector = norm;
    const before = this.snapshot;
    this.stepVector(this.now());
    if (this.snapshot === before && this.walkingInputActive)
      this.listeners.forEach((listener) => listener());
  }
  releaseMovement(source: string | number): void {
    if (!this.heldInputs.delete(source)) return;
    this.heldDirection = undefined;
    for (const direction of this.heldInputs.values())
      this.heldDirection = direction;
  }
  clearMovement(): void {
    this.heldInputs.clear();
    this.heldDirection = undefined;
    this.vectorInputs.clear();
    this.activeVector = undefined;
    this.vectorAccumX = 0;
    this.vectorAccumY = 0;
  }
  private stepVector(now: number): void {
    const v = this.activeVector;
    if (!v || this.snapshot.phase !== 'playing') return;
    const delay =
      now < this.lastPulse + this.rules.expansionMs
        ? Math.ceil(
            (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
          )
        : gameConfig.moveCooldownMs;
    if (now - this.lastAttempt < delay) return;

    const ax = Math.abs(v.x);
    const ay = Math.abs(v.y);
    const horiz: Direction | undefined = ax > 0.12 ? (v.x > 0 ? 'E' : 'W') : undefined;
    const vert: Direction | undefined = ay > 0.12 ? (v.y > 0 ? 'S' : 'N') : undefined;

    let chosen: Direction;
    if (horiz && vert) {
      const canH = !simulateMove(this.maze, this.snapshot.position, horiz).collision;
      const canV = !simulateMove(this.maze, this.snapshot.position, vert).collision;
      if (canH && !canV) {
        this.vectorAccumX = 0;
        this.vectorAccumY = 0;
        chosen = horiz;
      } else if (canV && !canH) {
        this.vectorAccumX = 0;
        this.vectorAccumY = 0;
        chosen = vert;
      } else if (canH && canV) {
        // Weighted proportional axis stepping matches straight movement speed over grid edges.
        this.vectorAccumX += ax;
        this.vectorAccumY += ay;
        if (this.vectorAccumX >= this.vectorAccumY) {
          this.vectorAccumX -= 1;
          chosen = horiz;
        } else {
          this.vectorAccumY -= 1;
          chosen = vert;
        }
      } else {
        chosen = ax >= ay ? horiz : vert;
      }
    } else {
      chosen = horiz ?? vert ?? (ax >= ay ? (v.x >= 0 ? 'E' : 'W') : (v.y >= 0 ? 'S' : 'N'));
    }
    this.move(chosen, now);
  }
  private recoveredExpansionUntil = -Infinity;
  private actionListener: ((action: Action) => void) | undefined;
  private allowAction: ((action: Action) => boolean | 'pending') | undefined;
  setActionListener(
    listener: ((action: Action) => void) | undefined,
    allow?: (action: Action) => boolean | 'pending'
  ): void {
    this.allowAction = allow;
    this.actionListener = listener;
  }
  restore(actions: readonly RleAction[]): void {
    this.clearMovement();
    const state = replay(this.maze, actions, { stopAtExit: this.stopAtExit });
    this.history = state.history;
    const now = this.now();
    // Resume a legal continuation of the minimum replay timeline, never skip its cooldowns.
    this.lastAttempt = now - (state.minimumTimeMs - state.lastMoveAtMs);
    this.lastPulse = now - (state.minimumTimeMs - state.lastPulseAtMs);
    this.recoveredExpansionUntil = this.lastPulse + this.rules.expansionMs;
    this.visualPosition.x = state.position.x;
    this.visualPosition.y = state.position.y;
    this.visualQueue = [];
    this.visualState.walkDistance = 0;
    this.visualState.moving = false;
    this.visualState.facingX = 0;
    this.lastVisualAt = now;
    this.snapshot = {
      ...this.initial(),
      position: state.position,
      expanding: now < this.recoveredExpansionUntil,
      steps: state.steps,
      attempts: state.steps + state.collisions,
      pulseCount: state.sonarPulses,
      phase: state.completed ? 'won' : 'playing',
      feedback: state.completed ? 'won' : 'ready',
      imprints: state.imprintedWallIds.map((wallId) => ({
        wallId,
        arrivedAtMs: 0,
      })),
      mirrors: state.mirrors,
    };
  }
  private history = emptyImprintHistory();
  private computer: SonarComputer | undefined;
  setSonarComputer(computer: SonarComputer | undefined): void {
    this.computer = computer;
    computer?.prepare(this.snapshot.position);
  }
  private lastAttempt = -Infinity;
  private lastPulse = -Infinity;
  private lastVisualAt = -Infinity;
  private readonly visualPosition: { x: number; y: number };
  private readonly visualState: {
    position: { x: number; y: number };
    walkDistance: number;
    moving: boolean;
    facingX: number;
  };
  private visualQueue: CellPosition[] = [];
  private readonly rules: ReturnType<typeof gameplayRules>;
  private readonly stopAtExit: boolean;
  private snapshot: GameSnapshot;
  private listeners = new Set<() => void>();

  constructor(
    readonly maze: Maze,
    private readonly now: () => number,
    options: { stopAtExit?: boolean } = {}
  ) {
    this.stopAtExit = options.stopAtExit ?? true;
    this.rules = gameplayRules(maze);
    this.visualPosition = { x: maze.start.x, y: maze.start.y };
    this.visualState = {
      position: this.visualPosition,
      walkDistance: 0,
      moving: false,
      facingX: 0,
    };
    this.snapshot = this.initial();
  }
  getVisualState = (): VisualLocomotionState => this.visualState;
  private initial(): GameSnapshot {
    return {
      imprints: [],
      mirrors: [],
      position: this.maze.start,
      step: null,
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
  move(direction: Direction, now = this.now()): void {
    const expansionEnd = this.lastPulse + this.rules.expansionMs;
    const delay =
      now < expansionEnd
        ? Math.ceil(
            (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
          )
        : gameConfig.moveCooldownMs;
    if (this.snapshot.phase === 'won' || now - this.lastAttempt < delay) return;
    const allowed = this.allowAction?.({ type: 'move', direction });
    if (allowed === false || allowed === 'pending') {
      if (allowed === false) this.clearMovement();
      return;
    }
    const heldStep =
      (this.heldDirection === direction || this.activeVector !== undefined) &&
      Number.isFinite(this.lastAttempt) &&
      now - this.lastAttempt < delay * 2;
    this.lastAttempt = heldStep ? this.lastAttempt + delay : now;
    const from = this.snapshot.position;
    const result = simulateMove(this.maze, from, direction);
    const won = this.stopAtExit && result.reachedExit;
    // Finish at the cell centre before another legal step can turn a corner.
    const durationMs = Math.min(
      delay,
      Math.max(gameConfig.moveCooldownMs, expansionEnd - now)
    );
    if (!Number.isFinite(this.lastVisualAt)) this.lastVisualAt = now;
    if (!result.collision) {
      if (!this.visualQueue.length) this.lastVisualAt = now;
      this.visualQueue.push({ ...result.position });
    }
    if (won) this.clearMovement();
    this.snapshot = {
      ...this.snapshot,
      position: result.position,
      step: result.collision ? null : { from, startedAtMs: now, durationMs },
      steps: this.snapshot.steps + (result.collision ? 0 : 1),
      attempts: this.snapshot.attempts + 1,
      feedback: won ? 'won' : result.collision ? 'collision' : 'moved',
      phase: won ? 'won' : 'playing',
    };
    this.computer?.prepare(this.snapshot.position);
    this.actionListener?.({ type: 'move', direction });
    this.listeners.forEach((listener) => listener());
  }
  sendEcho(): boolean {
    const now = this.now();
    if (
      this.snapshot.phase === 'won' ||
      now - this.lastPulse < gameConfig.sonarCooldownMs
    )
      return false;
    if (this.allowAction && this.allowAction({ type: 'sonar' }) !== true)
      return false;
    this.lastPulse = now;
    const origin = { ...this.snapshot.position };
    const pulse: Pulse = {
      number: this.snapshot.pulseCount + 1,
      origin,
      startedAtMs: now,
      result:
        this.computer?.trace(origin) ??
        traceSonar(this.maze, origin, this.rules.sonarRangeCells),
    };
    const imprint = applyImprintPulse(
      this.history,
      pulse.number,
      pulse.result,
      this.maze.rulesVersion,
      this.rules.imprintMaxRadiusCells
    );
    this.history = imprint.history;
    const mirrors = [...this.snapshot.mirrors];
    const revealMirror = (
      position: CellPosition,
      step: number,
      mount = mirrorMountAt(this.maze, position)
    ) => {
      if (!mount) return;
      const arrivedAtMs = now + step * gameConfig.sonarStepMs;
      const index = mirrors.findIndex(
        (m) => m.position.x === position.x && m.position.y === position.y
      );
      if (index < 0) mirrors.push({ position, mount, arrivedAtMs });
      else if (arrivedAtMs < mirrors[index]!.arrivedAtMs)
        mirrors[index] = { position, mount, arrivedAtMs };
    };
    revealMirror(origin, 0);
    for (const segment of pulse.result.reflectedSegments)
      revealMirror(segment.cell, segment.distanceUnits, segment.turn);
    this.snapshot = {
      ...this.snapshot,
      mirrors,
      imprints: [
        ...this.snapshot.imprints,
        ...imprint.newlyImprinted.map((hit) => ({
          wallId: hit.wallId,
          arrivedAtMs: now + hit.arrivalStep * gameConfig.sonarStepMs,
        })),
      ],
      pulseCount: pulse.number,
      expanding: true,
      feedback: 'echoSent',
      pulses: [
        ...this.snapshot.pulses.filter(
          (p) => now < p.startedAtMs + this.rules.pulseLifetimeMs
        ),
        pulse,
      ],
    };
    this.actionListener?.({ type: 'sonar' });
    this.listeners.forEach((listener) => listener());
    return true;
  }
  advance(now: number): void {
    if (this.heldDirection) this.move(this.heldDirection, now);
    else if (this.activeVector) this.stepVector(now);
    this.advanceVisual(now);
    let expired = false;
    let expanding = now < this.recoveredExpansionUntil;
    for (let i = 0; i < this.snapshot.pulses.length; i++) {
      const pulse = this.snapshot.pulses[i]!;
      if (now >= pulse.startedAtMs + this.rules.pulseLifetimeMs) expired = true;
      if (isExpanding(pulse, now, this.rules.expansionMs)) expanding = true;
    }
    const pulses = expired
      ? this.snapshot.pulses.filter(
          (p) => now < p.startedAtMs + this.rules.pulseLifetimeMs
        )
      : this.snapshot.pulses;
    // Only lifecycle boundaries notify React; wall fades and smooth locomotion stay in Canvas.
    if (
      pulses.length === this.snapshot.pulses.length &&
      expanding === this.snapshot.expanding
    )
      return;
    this.snapshot = { ...this.snapshot, pulses, expanding };
    this.listeners.forEach((listener) => listener());
  }
  private advanceVisual(now: number): void {
    const rawDt = Number.isFinite(this.lastVisualAt)
      ? Math.max(0, now - this.lastVisualAt)
      : 0;
    const dt = Math.min(rawDt, gameConfig.joystick.maxVisualDtMs);
    this.lastVisualAt = now;
    if (!this.visualQueue.length) {
      this.visualState.moving = false;
      return;
    }
    if (dt <= 0) {
      this.visualState.moving = true;
      return;
    }
    const expansionEnd = this.lastPulse + this.rules.expansionMs;
    const rateFactor =
      now < expansionEnd ? gameConfig.sonarMovementPercent / 100 : 1;
    let queuedDist = 0;
    let prevX = this.visualPosition.x;
    let prevY = this.visualPosition.y;
    for (let i = 0; i < this.visualQueue.length; i++) {
      const waypoint = this.visualQueue[i]!;
      queuedDist += Math.hypot(waypoint.x - prevX, waypoint.y - prevY);
      prevX = waypoint.x;
      prevY = waypoint.y;
    }
    const catchUp =
      rawDt > gameConfig.joystick.maxVisualDtMs || queuedDist <= 1.05
        ? 1
        : Math.min(1.6, queuedDist);
    const speed = (rateFactor * catchUp) / gameConfig.moveCooldownMs;
    let budget = dt * speed;
    let moved = 0;
    while (budget > 0 && this.visualQueue.length > 0) {
      const target = this.visualQueue[0]!;
      const dx = target.x - this.visualPosition.x;
      const dy = target.y - this.visualPosition.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 1e-6) {
        this.visualPosition.x = target.x;
        this.visualPosition.y = target.y;
        this.visualQueue.shift();
        continue;
      }
      if (dx !== 0) this.visualState.facingX = Math.sign(dx);
      else if (dy !== 0) this.visualState.facingX = 0;
      if (dist <= budget) {
        this.visualPosition.x = target.x;
        this.visualPosition.y = target.y;
        this.visualState.walkDistance += dist;
        moved += dist;
        budget -= dist;
        this.visualQueue.shift();
      } else {
        const ratio = budget / dist;
        this.visualPosition.x += dx * ratio;
        this.visualPosition.y += dy * ratio;
        this.visualState.walkDistance += budget;
        moved += budget;
        budget = 0;
      }
    }
    this.visualState.moving = moved > 0 || this.visualQueue.length > 0;
  }
  reset(): void {
    this.clearMovement();
    this.recoveredExpansionUntil = -Infinity;
    this.history = emptyImprintHistory();
    this.lastAttempt = -Infinity;
    this.lastPulse = -Infinity;
    this.lastVisualAt = -Infinity;
    this.visualPosition.x = this.maze.start.x;
    this.visualPosition.y = this.maze.start.y;
    this.visualQueue = [];
    this.visualState.walkDistance = 0;
    this.visualState.moving = false;
    this.visualState.facingX = 0;
    this.snapshot = this.initial();
    this.computer?.prepare(this.snapshot.position);
    this.listeners.forEach((listener) => listener());
  }
}
