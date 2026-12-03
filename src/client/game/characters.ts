import type { FamilyMemberId } from '../../shared/reunion/family';

export const appearances = ['neutral', 'masculine', 'feminine'] as const;
export type Appearance = (typeof appearances)[number];
export type CharacterRole = 'player' | 'partner';
export type Characters = Record<CharacterRole, Appearance>;

export const defaultCharacters: Characters = {
  player: 'neutral',
  partner: 'neutral',
};

export type MascotType = 'humanoid' | 'pet';
export type AntennaStyle = 'classic' | 'upright' | 'angled' | 'double';
export type AccessoryStyle =
  | 'collar'
  | 'bowtie'
  | 'ribbon'
  | 'scarf'
  | 'glasses'
  | 'cap'
  | 'roundGlasses';
export type FacialExpression = 'happy' | 'cheerful' | 'gentle';

export type MascotConfig = Readonly<{
  type: MascotType;
  bodyColor: string;
  outlineColor: string;
  antennaTipColor: string;
  antennaStyle: AntennaStyle;
  accessory: AccessoryStyle;
  expression: FacialExpression;
  sizeFactor: number;
  hasCane?: boolean;
}>;

export type MascotDrawOptions = Readonly<{
  config: MascotConfig;
  accentColor: string;
  waiting: boolean;
  stride: number;
  breath: number;
  lean: number;
  blinking?: boolean;
  reunionGlow?: number;
  discoveryProgress?: number;
}>;

export const snooPalette = {
  body: '#FFFFFF',
  ink: '#0B1418',
  antennaTip: '#FF6B3D',
  partnerTip: '#FF8A3D',
} as const;

const antennaPaths: Record<AntennaStyle, string> = {
  classic: 'M0 -5.0 Q0.3 -7.2 2.2 -7.4',
  upright: 'M0 -5.0 L0.9 -7.5 L2.2 -7.6',
  angled: 'M0 -5.0 Q-0.6 -7.0 -2.1 -7.3',
  double: 'M0 -5.0 Q0.6 -7.2 2.3 -7.3',
};

const antennaTips: Record<AntennaStyle, { x: number; y: number }> = {
  classic: { x: 2.3, y: -7.4 },
  upright: { x: 2.3, y: -7.6 },
  angled: { x: -2.2, y: -7.3 },
  double: { x: 2.4, y: -7.3 },
};

export function playerMascotConfig(
  appearance: Appearance,
  role: CharacterRole
): MascotConfig {
  const antennaStyle: AntennaStyle =
    appearance === 'masculine'
      ? 'upright'
      : appearance === 'feminine'
        ? 'angled'
        : 'classic';
  const accessory: AccessoryStyle =
    appearance === 'masculine'
      ? 'bowtie'
      : appearance === 'feminine'
        ? 'ribbon'
        : 'collar';
  return {
    type: 'humanoid',
    bodyColor: snooPalette.body,
    outlineColor: snooPalette.ink,
    antennaTipColor:
      role === 'partner' ? snooPalette.partnerTip : snooPalette.antennaTip,
    antennaStyle,
    accessory,
    expression: role === 'partner' ? 'cheerful' : 'happy',
    sizeFactor: 1,
  };
}

export function familyMascotConfig(memberId: FamilyMemberId): MascotConfig {
  switch (memberId) {
    case 'mother':
      return {
        type: 'humanoid',
        bodyColor: snooPalette.body,
        outlineColor: snooPalette.ink,
        antennaTipColor: snooPalette.antennaTip,
        antennaStyle: 'angled',
        accessory: 'scarf',
        expression: 'cheerful',
        sizeFactor: 1,
      };
    case 'father':
      return {
        type: 'humanoid',
        bodyColor: snooPalette.body,
        outlineColor: snooPalette.ink,
        antennaTipColor: snooPalette.antennaTip,
        antennaStyle: 'upright',
        accessory: 'glasses',
        expression: 'happy',
        sizeFactor: 1.03,
      };
    case 'sibling':
      return {
        type: 'humanoid',
        bodyColor: snooPalette.body,
        outlineColor: snooPalette.ink,
        antennaTipColor: snooPalette.antennaTip,
        antennaStyle: 'double',
        accessory: 'cap',
        expression: 'cheerful',
        sizeFactor: 0.9,
      };
    case 'grandparent':
      return {
        type: 'humanoid',
        bodyColor: snooPalette.body,
        outlineColor: snooPalette.ink,
        antennaTipColor: snooPalette.partnerTip,
        antennaStyle: 'classic',
        accessory: 'roundGlasses',
        expression: 'gentle',
        sizeFactor: 0.98,
        hasCane: true,
      };
    case 'pet':
      return {
        type: 'pet',
        bodyColor: snooPalette.body,
        outlineColor: snooPalette.ink,
        antennaTipColor: snooPalette.antennaTip,
        antennaStyle: 'classic',
        accessory: 'collar',
        expression: 'cheerful',
        sizeFactor: 0.94,
      };
  }
}

export function mascotSvgMeta(config: MascotConfig) {
  return {
    antennaPath: antennaPaths[config.antennaStyle],
    antennaTip: antennaTips[config.antennaStyle],
  };
}

function drawCapsuleLimb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  fill: string,
  stroke: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.72, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

// Compile once per renderer. The animation loop only draws precomputed paths and ellipses.
export class CharacterPainter {
  private readonly antennae: Record<AntennaStyle, Path2D> = {
    classic: new Path2D(antennaPaths.classic),
    upright: new Path2D(antennaPaths.upright),
    angled: new Path2D(antennaPaths.angled),
    double: new Path2D(antennaPaths.double),
  };
  private readonly smileHappy = new Path2D('M-1.35 -0.65 Q0 0.45 1.35 -0.65');
  private readonly smileCheerful = new Path2D(
    'M-1.5 -0.7 Q0 0.7 1.5 -0.7'
  );
  private readonly smileGentle = new Path2D('M-1.15 -0.55 Q0 0.25 1.15 -0.55');
  private readonly capBrim = new Path2D(
    'M-3.9 -3.8 Q0 -6.4 3.9 -3.8 L4.9 -3.4 L-3.6 -3.4 Z'
  );
  private readonly bowtiePath = new Path2D(
    'M-1.5 0.9 L0 1.45 L1.5 0.9 L1.5 2.0 L0 1.45 L-1.5 2.0 Z'
  );
  private readonly ribbonPath = new Path2D(
    'M-2.7 -5.5 L-1.5 -4.9 L-2.4 -4.2 Z M-0.5 -5.4 L-1.5 -4.9 L-0.7 -4.2 Z'
  );
  private readonly canePath = new Path2D(
    'M3.5 2.4 L4.0 7.4 M3.0 2.4 Q3.7 1.7 4.4 2.4'
  );

  drawFamilyMember(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    color: string,
    memberId: FamilyMemberId,
    breath: number,
    blinking = false,
    discoveryProgress?: number
  ): void {
    this.drawMascot(ctx, x, y, scale, {
      config: familyMascotConfig(memberId),
      accentColor: color,
      waiting: memberId === 'mother',
      stride: 0,
      breath,
      lean: 0,
      blinking,
      ...(discoveryProgress === undefined ? {} : { discoveryProgress }),
    });
  }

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
    lean: number,
    blinking = false,
    reunionGlow = 0
  ): void {
    this.drawMascot(ctx, x, y, scale, {
      config: playerMascotConfig(appearance, waiting ? 'partner' : 'player'),
      accentColor: color,
      waiting,
      stride,
      breath,
      lean,
      blinking,
      reunionGlow,
    });
  }

  drawMascot(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    options: MascotDrawOptions
  ): void {
    const {
      config,
      accentColor,
      waiting,
      stride,
      breath,
      lean,
      blinking = false,
      reunionGlow = 0,
      discoveryProgress,
    } = options;
    const s = scale * config.sizeFactor;
    const strokeWidth = Math.max(0.75, Math.min(1.15, 0.85 / Math.max(0.4, s)));
    const bob = breath * 0.24 - Math.abs(stride) * 0.45;
    const hop =
      discoveryProgress !== undefined &&
      discoveryProgress >= 0 &&
      discoveryProgress < 1
        ? Math.sin(discoveryProgress * Math.PI) * 1.4
        : 0;

    ctx.save();
    ctx.translate(x, y - hop);
    ctx.scale(s, s);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth;

    // Lightweight translucent illumination aura (zero shadowBlur passes)
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.14 + reunionGlow * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0.2, 8.2 + reunionGlow * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.22 + reunionGlow * 0.12;
    ctx.beginPath();
    ctx.arc(0, 0.2, 6.1 + reunionGlow * 0.9, 0, Math.PI * 2);
    ctx.fill();

    if (
      discoveryProgress !== undefined &&
      discoveryProgress >= 0 &&
      discoveryProgress < 1
    ) {
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = (1 - discoveryProgress) * 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5 + discoveryProgress * 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (config.type === 'pet') {
      this.drawPet(ctx, accentColor, config, breath, blinking, strokeWidth);
      ctx.restore();
      return;
    }

    const legSwing = stride * 0.62;
    const leftLift = Math.max(0, stride) * 0.65;
    const rightLift = Math.max(0, -stride) * 0.65;

    // Legs (animated by distance traveled)
    drawCapsuleLimb(
      ctx,
      -1.45,
      4.3 - leftLift,
      0.95,
      1.75,
      legSwing,
      config.bodyColor,
      accentColor
    );
    drawCapsuleLimb(
      ctx,
      1.45,
      4.3 - rightLift,
      0.95,
      1.75,
      -legSwing,
      config.bodyColor,
      accentColor
    );

    // Body + arms + head bob together gently
    ctx.translate(0, bob);
    ctx.rotate(lean * 0.08);

    // Left arm
    drawCapsuleLimb(
      ctx,
      -3.0,
      1.7,
      0.8,
      1.65,
      0.22 - legSwing * 0.85,
      config.bodyColor,
      accentColor
    );
    // Right arm (raised waving when waiting)
    drawCapsuleLimb(
      ctx,
      3.0,
      waiting ? 1.5 : 1.7,
      0.8,
      1.65,
      waiting ? -2.25 + breath * 0.14 : -0.22 + legSwing * 0.85,
      config.bodyColor,
      accentColor
    );

    // Compact rounded Snoo torso
    ctx.beginPath();
    ctx.ellipse(0, 3.0, 2.75, 2.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = config.bodyColor;
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Torso accessory
    if (config.accessory === 'collar') {
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-1.8, 1.3);
      ctx.quadraticCurveTo(0, 2.1, 1.8, 1.3);
      ctx.stroke();
    } else if (config.accessory === 'scarf') {
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.ellipse(0, 1.4, 2.4, 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(0.6, 1.5, 1.1, 2.2);
    } else if (config.accessory === 'bowtie') {
      ctx.fillStyle = accentColor;
      ctx.fill(this.bowtiePath);
    }

    if (config.hasCane) {
      ctx.strokeStyle = accentColor;
      ctx.stroke(this.canePath);
    }

    // Antenna (sways gently with stride and idle breath)
    ctx.save();
    ctx.translate(0, -5.0);
    ctx.rotate(-lean * 0.22 + stride * 0.14 + breath * 0.06);
    ctx.translate(0, 5.0);
    ctx.strokeStyle = accentColor;
    ctx.stroke(this.antennae[config.antennaStyle]);
    const tip = antennaTips[config.antennaStyle];
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = config.antennaTipColor;
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = strokeWidth * 0.65;
    ctx.stroke();
    ctx.lineWidth = strokeWidth;
    ctx.restore();

    // Side ears
    for (const ex of [-4.45, 4.45]) {
      ctx.beginPath();
      ctx.arc(ex, -2.05, 1.05, 0, Math.PI * 2);
      ctx.fillStyle = config.bodyColor;
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.stroke();
    }

    // Large rounded Snoo head
    ctx.beginPath();
    ctx.ellipse(0, -1.85, 4.45, 3.25, 0, 0, Math.PI * 2);
    ctx.fillStyle = config.bodyColor;
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Head accessories
    if (config.accessory === 'cap') {
      ctx.fillStyle = accentColor;
      ctx.fill(this.capBrim);
    } else if (config.accessory === 'ribbon') {
      ctx.fillStyle = accentColor;
      ctx.fill(this.ribbonPath);
    }

    // Facial features (gaze shifts subtly in movement direction)
    const gazeX = lean * 0.48;
    ctx.fillStyle = config.outlineColor;
    ctx.strokeStyle = config.outlineColor;
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(-2.35 + gazeX, -2.05);
      ctx.quadraticCurveTo(-1.7 + gazeX, -1.6, -1.05 + gazeX, -2.05);
      ctx.moveTo(1.05 + gazeX, -2.05);
      ctx.quadraticCurveTo(1.7 + gazeX, -1.6, 2.35 + gazeX, -2.05);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-1.7 + gazeX, -2.05, 0.72, 0, Math.PI * 2);
      ctx.arc(1.7 + gazeX, -2.05, 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glasses accessories
    if (config.accessory === 'glasses') {
      ctx.strokeStyle = config.outlineColor;
      ctx.lineWidth = strokeWidth * 0.75;
      ctx.strokeRect(-2.7 + gazeX, -2.85, 2.0, 1.55);
      ctx.strokeRect(0.7 + gazeX, -2.85, 2.0, 1.55);
      ctx.beginPath();
      ctx.moveTo(-0.7 + gazeX, -2.15);
      ctx.lineTo(0.7 + gazeX, -2.15);
      ctx.stroke();
      ctx.lineWidth = strokeWidth;
    } else if (config.accessory === 'roundGlasses') {
      ctx.strokeStyle = config.outlineColor;
      ctx.lineWidth = strokeWidth * 0.75;
      ctx.beginPath();
      ctx.arc(-1.7 + gazeX, -2.05, 1.05, 0, Math.PI * 2);
      ctx.moveTo(-0.65 + gazeX, -2.05);
      ctx.lineTo(0.65 + gazeX, -2.05);
      ctx.moveTo(2.75 + gazeX, -2.05);
      ctx.arc(1.7 + gazeX, -2.05, 1.05, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = strokeWidth;
    }

    // Small friendly smile
    ctx.save();
    ctx.translate(gazeX, 0);
    ctx.strokeStyle = config.outlineColor;
    ctx.stroke(
      config.expression === 'cheerful'
        ? this.smileCheerful
        : config.expression === 'gentle'
          ? this.smileGentle
          : this.smileHappy
    );
    ctx.restore();

    ctx.restore();
  }

  private drawPet(
    ctx: CanvasRenderingContext2D,
    accentColor: string,
    config: MascotConfig,
    breath: number,
    blinking: boolean,
    strokeWidth: number
  ): void {
    ctx.translate(0, breath * 0.2);
    // Wagging tail
    ctx.strokeStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(-3.4, 2.2);
    ctx.quadraticCurveTo(-5.8, 0.2 + breath * 0.8, -5.1, -1.6 + breath * 0.8);
    ctx.stroke();

    // Four short rounded legs
    for (const lx of [-2.8, -1.4, 0.9, 2.3]) {
      drawCapsuleLimb(ctx, lx, 3.8, 0.65, 1.35, 0, config.bodyColor, accentColor);
    }

    // Rounded white body
    ctx.beginPath();
    ctx.ellipse(-0.3, 2.7, 3.5, 2.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = config.bodyColor;
    ctx.fill();
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Collar
    ctx.strokeStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(1.1, 1.2);
    ctx.lineTo(2.6, 2.7);
    ctx.stroke();

    // Short antenna on pet head
    ctx.strokeStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(2.4, -3.5);
    ctx.quadraticCurveTo(2.8, -5.4, 4.1, -5.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(4.2, -5.6, 0.9, 0, Math.PI * 2);
    ctx.fillStyle = config.antennaTipColor;
    ctx.fill();

    // Floppy ears + rounded Snoo-pet head
    ctx.fillStyle = config.bodyColor;
    ctx.strokeStyle = accentColor;
    for (const [ex, rot] of [
      [-0.3, 0.45],
      [4.7, -0.45],
    ] as const) {
      ctx.save();
      ctx.translate(ex, -1.5);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0.9, 0.9, 1.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.ellipse(2.2, -1.3, 3.0, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes & tiny nose/smile
    ctx.fillStyle = config.outlineColor;
    ctx.strokeStyle = config.outlineColor;
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(0.8, -1.5);
      ctx.lineTo(1.7, -1.5);
      ctx.moveTo(2.9, -1.5);
      ctx.lineTo(3.8, -1.5);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(1.3, -1.5, 0.58, 0, Math.PI * 2);
      ctx.arc(3.3, -1.5, 0.58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = strokeWidth * 0.8;
    ctx.beginPath();
    ctx.arc(2.3, -0.5, 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = strokeWidth;
  }
}
