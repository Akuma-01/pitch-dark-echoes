export const appearances = ['neutral', 'masculine', 'feminine'] as const;
export type Appearance = (typeof appearances)[number];
export type CharacterRole = 'player' | 'partner';
export type Characters = Record<CharacterRole, Appearance>;

export const defaultCharacters: Characters = {
  player: 'neutral',
  partner: 'neutral',
};

// All figures share the same height, light and reach. A collar, jacket or
// curved tunic gives each silhouette a different outline even when stationary.
export const torso = {
  neutral: 'M0 -3 L0 2 M-1.6 -2.8 L1 -1.5',
  masculine: 'M-1.9 -2.7 Q0 -3.6 1.9 -2.7 L1 1.8 H-1 Z',
  feminine:
    'M-1.2 -2.9 Q0 -3.4 1.2 -2.9 Q0.7 -0.5 1.7 2 Q0 2.5 -1.7 2 Q-0.7 -0.5 -1.2 -2.9',
} satisfies Record<Appearance, string>;
export const limbs = {
  leftArm: 'M-1 -2.6 L-2.8 -0.6 L-3.5 1',
  rightArm: 'M1 -2.6 L2.7 -1 L3.5 0.7',
  wave: 'M1 -2.6 L3.2 -3.6 L4.2 -6.1',
  leftLeg: 'M0 1.8 L-1.5 4.2 L-2.3 7',
  rightLeg: 'M0 1.8 L1.3 4.3 L2.2 7',
};

function paths<T extends string>(data: Record<T, string>): Record<T, Path2D> {
  const result = {} as Record<T, Path2D>;
  for (const key in data) result[key] = new Path2D(data[key]);
  return result;
}

// Compile once per renderer. The animation loop only transforms existing paths.
export class CharacterPainter {
  private readonly bodies = paths(torso);
  private readonly limbs = paths(limbs);

  draw(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string,
    appearance: Appearance,
    waiting: boolean,
    stride: number,
    breath: number,
    lean: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = color;
    ctx.shadowBlur = Math.min(3, scale * 1.5);
    ctx.lineWidth = 1.45;
    ctx.lineCap = ctx.lineJoin = 'round';

    const leg = stride * 0.44;
    this.strokeLimb(ctx, this.limbs.leftLeg, 0, 1.8, leg);
    this.strokeLimb(ctx, this.limbs.rightLeg, 0, 1.8, -leg);
    ctx.translate(0, breath * 0.32 - Math.abs(stride) * 0.45);
    ctx.rotate(lean * 0.08);
    ctx.stroke(this.bodies[appearance]);
    this.strokeLimb(ctx, this.limbs.leftArm, -1, -2.6, -leg);
    this.strokeLimb(
      ctx,
      waiting ? this.limbs.wave : this.limbs.rightArm,
      1,
      -2.6,
      waiting ? breath * 0.07 : leg
    );
    ctx.beginPath();
    ctx.arc(0, -5.7, 1.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private strokeLimb(
    ctx: CanvasRenderingContext2D,
    path: Path2D,
    x: number,
    y: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(-x, -y);
    ctx.stroke(path);
    ctx.restore();
  }
}
