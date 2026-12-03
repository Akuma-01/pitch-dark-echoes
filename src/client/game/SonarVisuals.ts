import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import { ObjectPool } from './ObjectPool';
import { visibleWalls, type Pulse } from './sonarVisibility';

export type SonarRing = { pulse: Pulse | null };
export type WallReveal = {
  pulse: Pulse | null;
  wall: number;
  arrivedAt: number;
  expiresAt: number;
};
export type WallGeometry = Readonly<{
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
}>;
export class SonarVisuals {
  readonly walls: readonly WallGeometry[];
  readonly strengths: Float64Array;
  readonly drawOrder: Int32Array;
  visibleCount = 0;
  readonly rings: ObjectPool<SonarRing>;
  readonly reveals: ObjectPool<WallReveal>;
  private readonly wallIndices = new Map<string, number>();
  private previous: readonly Pulse[] | undefined;
  private readonly orderedReveals: WallReveal[] = [];
  fallback = false;

  constructor(
    width: number,
    height: number,
    capacity?: number,
    private readonly rules = gameplayRules({})
  ) {
    capacity ??=
      Math.ceil(rules.pulseLifetimeMs / gameConfig.sonarCooldownMs) + 1;
    const hitsPerPulse = 4 * (rules.sonarRangeCells + 1) * 3;
    const walls: WallGeometry[] = [];
    for (let y = 0; y <= height; y++)
      for (let x = 0; x < width; x++)
        walls.push({ id: `H:${x}:${y}`, x, y, dx: 1, dy: 0 });
    for (let y = 0; y < height; y++)
      for (let x = 0; x <= width; x++)
        walls.push({ id: `V:${x}:${y}`, x, y, dx: 0, dy: 1 });
    // Match the tracer's canonical ordering at shared wall endpoints.
    walls.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    this.walls = walls;
    this.strengths = new Float64Array(walls.length);
    this.drawOrder = new Int32Array(walls.length);
    for (let i = 0; i < walls.length; i++)
      this.wallIndices.set(walls[i]!.id, i);
    this.rings = new ObjectPool<SonarRing>(
      capacity,
      () => ({ pulse: null }),
      (item) => {
        item.pulse = null;
      }
    );
    this.reveals = new ObjectPool<WallReveal>(
      capacity * hitsPerPulse,
      () => ({ pulse: null, wall: -1, arrivedAt: 0, expiresAt: 0 }),
      (item) => {
        item.pulse = null;
        item.wall = -1;
        item.arrivedAt = 0;
        item.expiresAt = 0;
      }
    );
  }
  wallIndex(id: string): number | undefined {
    return this.wallIndices.get(id);
  }
  private sync(pulses: readonly Pulse[]): void {
    if (this.previous === pulses) return;
    this.previous = pulses;
    this.fallback = false;
    for (let i = this.reveals.activeCount - 1; i >= 0; i--) {
      const reveal = this.reveals.at(i);
      if (!pulses.includes(reveal.pulse!)) this.reveals.release(reveal);
    }
    for (let i = this.rings.activeCount - 1; i >= 0; i--) {
      const ring = this.rings.at(i);
      if (!pulses.includes(ring.pulse!)) this.rings.release(ring);
    }
    for (let i = 0; i < pulses.length; i++) {
      const pulse = pulses[i]!;
      let found = false;
      for (let j = 0; j < this.rings.activeCount; j++)
        if (this.rings.at(j).pulse === pulse) {
          found = true;
          break;
        }
      if (found) continue;
      const ring = this.rings.acquire();
      if (!ring) {
        this.fallback = true;
        continue;
      }
      ring.pulse = pulse;
      for (let j = 0; j < pulse.result.wallArrivalData.length; j++) {
        const hit = pulse.result.wallArrivalData[j]!;
        const wall = this.wallIndices.get(hit.wallId);
        if (wall === undefined) continue;
        const reveal = this.reveals.acquire();
        if (!reveal) {
          this.fallback = true;
          break;
        }
        reveal.pulse = pulse;
        reveal.wall = wall;
        reveal.arrivedAt =
          pulse.startedAtMs + hit.arrivalStep * gameConfig.sonarStepMs;
        reveal.expiresAt =
          reveal.arrivedAt + this.rules.revealHoldMs + gameConfig.revealFadeMs;
      }
    }
    // A previous partial allocation must keep the correctness fallback until reset.
    if (this.reveals.exhaustions) this.fallback = true;
    this.orderedReveals.length = 0;
    for (let i = 0; i < this.reveals.activeCount; i++)
      this.orderedReveals.push(this.reveals.at(i));
    // Pool releases swap slots; restore the reference pulse/hit traversal order.
    this.orderedReveals.sort(
      (a, b) => a.pulse!.number - b.pulse!.number || a.wall - b.wall
    );
  }
  update(pulses: readonly Pulse[], now: number, reducedMotion: boolean): void {
    this.sync(pulses);
    this.strengths.fill(0);
    this.visibleCount = 0;
    if (this.fallback) {
      // Exhaustion may drop cosmetic rings, never logical wall visibility.
      for (const [id, value] of visibleWalls(
        pulses,
        now,
        reducedMotion,
        this.rules
      )) {
        const index = this.wallIndices.get(id);
        if (index !== undefined) {
          this.drawOrder[this.visibleCount++] = index;
          this.strengths[index] = value;
        }
      }
      return;
    }
    for (let i = 0; i < this.orderedReveals.length; i++) {
      const reveal = this.orderedReveals[i]!;
      const age = now - reveal.arrivedAt;
      if (age < 0 || now >= reveal.expiresAt) continue;
      const value =
        reducedMotion || age <= this.rules.revealHoldMs
          ? 1
          : 1 - (age - this.rules.revealHoldMs) / gameConfig.revealFadeMs;
      if (this.strengths[reveal.wall] === 0)
        this.drawOrder[this.visibleCount++] = reveal.wall;
      if (value > this.strengths[reveal.wall]!)
        this.strengths[reveal.wall] = value;
    }
  }
  clear(): void {
    this.rings.clear();
    this.reveals.clear();
    this.strengths.fill(0);
    this.visibleCount = 0;
    this.orderedReveals.length = 0;
    this.previous = undefined;
    this.fallback = false;
    this.reveals.exhaustions = 0;
    this.rings.exhaustions = 0;
  }
}
