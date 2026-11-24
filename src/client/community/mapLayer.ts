import type { CommunityMap } from '../../shared/community/types';
export function drawMap(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  map: CommunityMap,
  size: number,
  colors: { community: string; personal: string }
) {
  const tile = (size - 8) / Math.max(map.width, map.height);
  const peak = Math.max(1, ...Object.values(map.cells));
  ctx.fillStyle = colors.community;
  for (const [id, count] of Object.entries(map.cells)) {
    const [, x, y] = id.split(':');
    ctx.globalAlpha = 0.06 + (0.22 * count) / peak;
    ctx.fillRect(4 + Number(x) * tile, 4 + Number(y) * tile, tile, tile);
  }
  const own = new Set(map.ownWalls),
    wallPeak = Math.max(1, ...Object.values(map.walls));
  for (const [id, count] of Object.entries(map.walls)) {
    const [axis, x, y] = id.split(':'),
      sx = 4 + Number(x) * tile,
      sy = 4 + Number(y) * tile;
    // Keep even a single discovery legible over a heavily walked cell.
    ctx.globalAlpha = 0.6 + (0.4 * count) / wallPeak;
    ctx.strokeStyle = own.has(id) ? colors.personal : colors.community;
    ctx.lineWidth = own.has(id) ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (axis === 'H' ? tile : 0), sy + (axis === 'V' ? tile : 0));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
export function makeMapLayer(size: number) {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(size, size),
        ctx = canvas.getContext('2d');
      if (ctx) return { canvas, ctx };
    }
  } catch {
    /* Some webviews expose the constructor without a usable 2D context. */
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}
