import type { SonarVisuals, WallGeometry } from './SonarVisuals';

// Preblend the six-digit identity tokens so crossing, fading walls can share
// the brightest rim at a junction without adding two translucent strokes.
export function wallFadeColors(base: string, lit: string): string[] {
  const channel = (color: string, offset: number) =>
    Number.parseInt(color.slice(offset, offset + 2), 16);
  const ramp = (offset: number, t: number) =>
    Math.round(channel(base, offset) * (1 - t) + channel(lit, offset) * t);
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 255;
    return `rgb(${ramp(1, t)},${ramp(3, t)},${ramp(5, t)})`;
  });
}

function appendEdge(
  ctx: CanvasRenderingContext2D,
  wall: WallGeometry,
  margin: number,
  cell: number
) {
  ctx.moveTo(margin + wall.x * cell, margin + wall.y * cell);
  ctx.lineTo(
    margin + (wall.x + wall.dx) * cell,
    margin + (wall.y + wall.dy) * cell
  );
}

export function drawCorridorWalls(
  ctx: CanvasRenderingContext2D,
  visuals: SonarVisuals,
  imprintTimes: Float64Array,
  now: number,
  margin: number,
  cell: number,
  panel: string,
  temporary: readonly string[],
  remembered: readonly string[]
) {
  const width = Math.min(5, cell / 4, Math.max(3, cell * 0.14));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = remembered[0]!;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < visuals.walls.length; i++) {
    if (imprintTimes[i]! <= now)
      appendEdge(ctx, visuals.walls[i]!, margin, cell);
  }
  ctx.stroke();
  ctx.globalCompositeOperation = 'lighten';
  for (let i = 0; i < visuals.visibleCount; i++) {
    const index = visuals.drawOrder[i]!;
    const strength = visuals.strengths[index]!;
    const permanent = imprintTimes[index]! <= now;
    ctx.lineWidth = width * (1 + strength * 0.25);
    ctx.strokeStyle = (permanent ? remembered : temporary)[
      Math.round(strength * 255)
    ]!;
    ctx.beginPath();
    appendEdge(ctx, visuals.walls[index]!, margin, cell);
    ctx.stroke();
  }

  // Cut one continuous dark centre through the entire visible network after
  // joining its outside edges. Ends, bends and T-junctions have no end bars.
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = panel;
  ctx.lineWidth = width * 0.44;
  ctx.beginPath();
  for (let i = 0; i < visuals.walls.length; i++) {
    if (imprintTimes[i]! <= now || visuals.strengths[i]!)
      appendEdge(ctx, visuals.walls[i]!, margin, cell);
  }
  ctx.stroke();
  ctx.restore();
}
