import type { MazeDefinition } from '../../shared/types/maze';
import type { GameSnapshot } from './GameController';

export function drawMaze(
  canvas: HTMLCanvasElement,
  maze: MazeDefinition,
  snapshot: GameSnapshot
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const size = canvas.getBoundingClientRect().width;
  if (!size) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(size * ratio);
  canvas.height = Math.round(size * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const tokens = getComputedStyle(canvas);
  const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
  const margin = size * 0.045;
  const cell = (size - 2 * margin) / maze.width;
  context.fillStyle = color('panel');
  context.fillRect(0, 0, size, size);
  context.strokeStyle = color('imprint');
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.beginPath();
  for (const id of Object.keys(maze.walls)) {
    const [axis, rawX, rawY] = id.split(':');
    const x = margin + Number(rawX) * cell;
    const y = margin + Number(rawY) * cell;
    context.moveTo(x, y);
    context.lineTo(
      x + (axis === 'H' ? cell : 0),
      y + (axis === 'V' ? cell : 0)
    );
  }
  context.stroke();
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
