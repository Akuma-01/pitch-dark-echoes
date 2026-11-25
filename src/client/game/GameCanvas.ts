import type { Maze } from '../../shared/maze/compactMaze';
import { offsets } from '../../shared/maze/mazeIds';
import { gameConfig } from '../../shared/config/gameConfig';

import type { GameSnapshot } from './GameController';
import { expansionMs, isExpanding } from './sonarVisibility';

import { SonarVisuals } from './SonarVisuals';

export function stepProgress(
  step: GameSnapshot['step'],
  now: number,
  reducedMotion: boolean
) {
  if (!step || reducedMotion) return 1;
  return Math.max(0, Math.min(1, (now - step.startedAtMs) / step.durationMs));
}

export class GameCanvas {
  private readonly context: CanvasRenderingContext2D | null;
  readonly visuals: SonarVisuals;
  private size = 0;
  private ratio = 1;
  private panel = '';
  private phosphor = '';
  private amber = '';
  private imprint = '';
  private mirror = '';
  private previousImprints: GameSnapshot['imprints'] | undefined;
  private readonly imprintTimes: Float64Array;
  private ringOpacity = 0;
  private ringWidth = 0;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly maze: Maze
  ) {
    this.context = canvas.getContext('2d');
    this.visuals = new SonarVisuals(maze.width, maze.height);
    this.imprintTimes = new Float64Array(this.visuals.walls.length).fill(
      Infinity
    );
    this.resize();
  }
  resize(): void {
    this.size = this.canvas.getBoundingClientRect().width;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(this.size * this.ratio);
    if (this.canvas.width !== pixels) this.canvas.width = pixels;
    if (this.canvas.height !== pixels) this.canvas.height = pixels;
    const tokens = getComputedStyle(this.canvas);
    const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
    this.panel = color('panel');
    this.phosphor = color('phosphor');
    this.amber = color('amber');
    this.imprint = color('imprint');
    this.mirror = color('mirror');
    this.ringOpacity = Number(color('echo-ring-opacity'));
    this.ringWidth = Number(color('echo-ring-width'));
  }
  dispose(): void {
    this.visuals.clear();
  }
  draw(snapshot: GameSnapshot, now: number, reducedMotion: boolean): boolean {
    const context = this.context;
    const size = this.size;
    const maze = this.maze;
    if (!context || !size) return false;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.visuals.update(snapshot.pulses, now, reducedMotion);
    const margin = size * 0.045;
    const cell = (size - 2 * margin) / maze.width;
    context.fillStyle = this.panel;
    context.fillRect(0, 0, size, size);
    if (this.previousImprints !== snapshot.imprints) {
      this.previousImprints = snapshot.imprints;
      this.imprintTimes.fill(Infinity);
      for (const imprint of snapshot.imprints) {
        const index = this.visuals.walls.findIndex(
          (wall) => wall.id === imprint.wallId
        );
        if (index >= 0) this.imprintTimes[index] = imprint.arrivedAtMs;
      }
    }
    context.globalAlpha = 1;
    context.strokeStyle = this.imprint;
    context.lineWidth = 1;
    for (let i = 0; i < this.imprintTimes.length; i++) {
      if (now < this.imprintTimes[i]!) continue;
      const wall = this.visuals.walls[i]!;
      const x = margin + wall.x * cell,
        y = margin + wall.y * cell;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + wall.dx * cell, y + wall.dy * cell);
      context.stroke();
    }
    context.strokeStyle = this.phosphor;
    context.lineWidth = 2;
    context.lineCap = 'round';
    for (let i = 0; i < this.visuals.visibleCount; i++) {
      const index = this.visuals.drawOrder[i]!;
      const strength = this.visuals.strengths[index]!;
      const wall = this.visuals.walls[index]!;
      context.globalAlpha = strength;
      context.beginPath();
      const x = margin + wall.x * cell;
      const y = margin + wall.y * cell;
      context.moveTo(x, y);
      context.lineTo(x + wall.dx * cell, y + wall.dy * cell);
      context.stroke();
    }
    context.globalAlpha = 1;
    if (!reducedMotion) {
      context.save();
      context.beginPath();
      context.rect(margin, margin, size - 2 * margin, size - 2 * margin);
      context.clip();
      for (let i = 0; i < this.visuals.rings.activeCount; i++) {
        const pulse = this.visuals.rings.at(i).pulse!;
        if (!isExpanding(pulse, now)) continue;
        const progress = (now - pulse.startedAtMs) / expansionMs;
        context.globalAlpha = (1 - progress) * this.ringOpacity;
        context.lineWidth = this.ringWidth;
        context.beginPath();
        context.arc(
          margin + (pulse.origin.x + 0.5) * cell,
          margin + (pulse.origin.y + 0.5) * cell,
          progress * cell * gameConfig.sonarRangeCells,
          0,
          Math.PI * 2
        );
        context.stroke();
      }
      context.restore();
    }
    // Hatching and directional arrowheads communicate reflection without colour or motion.
    context.strokeStyle = this.mirror;
    context.lineWidth = 1.5;
    for (const tile of snapshot.mirrors) {
      if (now < tile.arrivedAtMs) continue;
      const x = margin + (tile.position.x + 0.5) * cell;
      const y = margin + (tile.position.y + 0.5) * cell;
      const slope = tile.orientation === '/' ? -1 : 1;
      const radius = cell * 0.24;
      context.beginPath();
      context.moveTo(x - radius, y - slope * radius);
      context.lineTo(x + radius, y + slope * radius);
      for (let k = -1; k <= 1; k++) {
        const hx = x + k * radius * 0.65,
          hy = y + slope * k * radius * 0.65;
        context.moveTo(hx, hy);
        context.lineTo(hx - radius * 0.3, hy + slope * radius * 0.3);
      }
      context.stroke();
    }
    for (const pulse of snapshot.pulses)
      for (const segment of pulse.result.reflectedSegments) {
        const age =
          now -
          pulse.startedAtMs -
          segment.distanceUnits * gameConfig.sonarStepMs;
        if (age < 0 || age >= gameConfig.revealHoldMs + gameConfig.revealFadeMs)
          continue;
        context.globalAlpha =
          reducedMotion || age <= gameConfig.revealHoldMs
            ? 1
            : 1 - (age - gameConfig.revealHoldMs) / gameConfig.revealFadeMs;
        const x = margin + (segment.cell.x + 0.5) * cell;
        const y = margin + (segment.cell.y + 0.5) * cell;
        const direction = offsets[segment.direction];
        const dx = direction.x * cell * 0.2,
          dy = direction.y * cell * 0.2;
        context.beginPath();
        context.moveTo(x - dx, y - dy);
        context.lineTo(x + dx, y + dy);
        context.moveTo(
          x + dx - dx * 0.5 - dy * 0.5,
          y + dy - dy * 0.5 + dx * 0.5
        );
        context.lineTo(x + dx, y + dy);
        context.lineTo(
          x + dx - dx * 0.5 + dy * 0.5,
          y + dy - dy * 0.5 - dx * 0.5
        );
        context.stroke();
      }
    context.globalAlpha = 1;
    const exitX = margin + (maze.exit.x + 0.5) * cell;
    const exitY = margin + (maze.exit.y + 0.5) * cell;
    context.strokeStyle = this.amber;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(exitX - cell * 0.18, exitY + cell * 0.22);
    context.lineTo(exitX - cell * 0.18, exitY - cell * 0.22);
    context.lineTo(exitX + cell * 0.18, exitY - cell * 0.22);
    context.lineTo(exitX + cell * 0.18, exitY + cell * 0.22);
    context.stroke();
    const { step, position } = snapshot;
    const from = step?.from ?? position;
    const progress = stepProgress(step, now, reducedMotion);
    const x = margin + (from.x + (position.x - from.x) * progress + 0.5) * cell;
    const y = margin + (from.y + (position.y - from.y) * progress + 0.5) * cell;
    const radius = cell * 0.15;
    context.fillStyle = this.phosphor;
    context.beginPath();
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y);
    context.lineTo(x, y + radius);
    context.lineTo(x - radius, y);
    context.closePath();
    context.fill();
    return progress < 1;
  }
}
