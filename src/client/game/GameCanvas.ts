import { gameConfig } from '../../shared/config/gameConfig';
import type { MazeDefinition } from '../../shared/types/maze';
import type { GameSnapshot } from './GameController';
import { expansionMs, isExpanding, visibleWalls } from './sonarVisibility';

export function drawMaze(
  canvas: HTMLCanvasElement,
  maze: MazeDefinition,
  snapshot: GameSnapshot,
  now: number,
  reducedMotion: boolean
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const size = canvas.getBoundingClientRect().width;
  if (!size) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(size * ratio))
    canvas.width = Math.round(size * ratio);
  if (canvas.height !== Math.round(size * ratio))
    canvas.height = Math.round(size * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const tokens = getComputedStyle(canvas);
  const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  const margin = size * 0.045;
  const cell = (size - 2 * margin) / maze.width;
  context.fillStyle = color('panel');
  context.fillRect(0, 0, size, size);
  context.strokeStyle = color('phosphor');
  context.lineWidth = 2;
  context.lineCap = 'round';
  for (const [id, strength] of visibleWalls(
    snapshot.pulses,
    now,
    reducedMotion
  )) {
    context.globalAlpha = strength;
    context.beginPath();
    const [axis, rawX, rawY] = id.split(':');
    const x = margin + Number(rawX) * cell;
    const y = margin + Number(rawY) * cell;
    context.moveTo(x, y);
    context.lineTo(
      x + (axis === 'H' ? cell : 0),
      y + (axis === 'V' ? cell : 0)
    );
    context.stroke();
  }
  context.globalAlpha = 1;
  if (!reducedMotion) {
    context.save();
    context.beginPath();
    context.rect(margin, margin, size - 2 * margin, size - 2 * margin);
    context.clip();
    for (const pulse of snapshot.pulses) {
      if (!isExpanding(pulse, now)) continue;
      const progress = (now - pulse.startedAtMs) / expansionMs;
      context.globalAlpha = (1 - progress) * Number(color('echo-ring-opacity'));
      context.lineWidth = Number(color('echo-ring-width'));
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
  context.strokeStyle = color('amber');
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
  context.fillStyle = color('phosphor');
  context.beginPath();
  context.moveTo(x, y - radius);
  context.lineTo(x + radius, y);
  context.lineTo(x, y + radius);
  context.lineTo(x - radius, y);
  context.closePath();
  context.fill();
}
