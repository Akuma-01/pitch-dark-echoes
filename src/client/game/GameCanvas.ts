import type { Maze } from '../../shared/maze/compactMaze';
import { gameConfig } from '../../shared/config/gameConfig';

import type { GameSnapshot } from './GameController';
import { expansionMs, isExpanding } from './sonarVisibility';

import { SonarVisuals } from './SonarVisuals';

export class GameCanvas {
  private readonly context: CanvasRenderingContext2D | null;
  readonly visuals: SonarVisuals;
  private size = 0;
  private ratio = 1;
  private panel = '';
  private phosphor = '';
  private amber = '';
  private ringOpacity = 0;
  private ringWidth = 0;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly maze: Maze
  ) {
    this.context = canvas.getContext('2d');
    this.visuals = new SonarVisuals(maze.width, maze.height);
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
    this.ringOpacity = Number(color('echo-ring-opacity'));
    this.ringWidth = Number(color('echo-ring-width'));
  }
  dispose(): void {
    this.visuals.clear();
  }
  draw(snapshot: GameSnapshot, now: number, reducedMotion: boolean): void {
    const context = this.context;
    const size = this.size;
    const maze = this.maze;
    if (!context || !size) return;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.visuals.update(snapshot.pulses, now, reducedMotion);
    const margin = size * 0.045;
    const cell = (size - 2 * margin) / maze.width;
    context.fillStyle = this.panel;
    context.fillRect(0, 0, size, size);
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
    const x = margin + (snapshot.position.x + 0.5) * cell;
    const y = margin + (snapshot.position.y + 0.5) * cell;
    const radius = cell * 0.15;
    context.fillStyle = this.phosphor;
    context.beginPath();
    context.moveTo(x, y - radius);
    context.lineTo(x + radius, y);
    context.lineTo(x, y + radius);
    context.lineTo(x - radius, y);
    context.closePath();
    context.fill();
  }
}
