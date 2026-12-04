import type { Maze } from '../../shared/maze/compactMaze';
import { mirrorCellUnits } from '../../shared/maze/mirrorMount';
import { offsets } from '../../shared/maze/mazeIds';
import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import type { ReunionDiscovery } from '../../shared/reunion/types';

import type { GameSnapshot, VisualLocomotionState } from './GameController';
import { isExpanding } from './sonarVisibility';

import { SonarVisuals } from './SonarVisuals';
import {
  drawCorridorWalls,
  drawPermanentWalls,
  wallFadeColors,
} from './corridorWalls';

import {
  CharacterPainter,
  defaultCharacters,
  type Characters,
} from './characters';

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
  private readonly rules: ReturnType<typeof gameplayRules>;
  readonly visuals: SonarVisuals;
  private readonly figures = new CharacterPainter();
  private size = 0;
  private ratio = 1;
  private panel = '';
  private phosphor = '';
  private amber = '';
  private community = '';
  private temporaryWallColors: string[] = [];
  private permanentWallColors: string[] = [];
  private mirror = '';
  private highlight = '';
  private readonly mirrorLight: Float32Array;
  private previousImprints: GameSnapshot['imprints'] | undefined;
  private readonly imprintTimes: Float64Array;
  private readonly permanentIndices: Int32Array;
  private permanentCount = 0;
  private nextImprintAtMs = Infinity;
  private imprintCacheCount = -1;
  private readonly imprintCanvas: HTMLCanvasElement | null;
  private readonly imprintContext: CanvasRenderingContext2D | null;
  private floorDots: Path2D | null = null;
  private muted = '';
  private ringOpacity = 0;
  private ringWidth = 0;
  private discoveredMembers: readonly ReunionDiscovery[] = [];
  private readonly discoveryTimes: Record<string, number> = {};
  private readonly hideExitPartner: boolean;
  private walkBlend = 0;
  private lastDrawAt = NaN;
  private lastSampleAt = 0;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly maze: Maze,
    private readonly characters: Characters = defaultCharacters,
    options: { hideExitPartner?: boolean } = {}
  ) {
    this.hideExitPartner = options.hideExitPartner ?? false;
    this.context = canvas.getContext('2d');
    this.imprintCanvas =
      typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this.imprintContext = this.imprintCanvas?.getContext('2d') ?? null;
    this.rules = gameplayRules(maze);
    this.visuals = new SonarVisuals(
      maze.width,
      maze.height,
      undefined,
      this.rules
    );
    this.mirrorLight = new Float32Array(maze.width * maze.height);
    this.imprintTimes = new Float64Array(this.visuals.walls.length).fill(
      Infinity
    );
    this.permanentIndices = new Int32Array(this.visuals.walls.length);
    this.resize();
  }
  setDiscoveredMembers(members: readonly ReunionDiscovery[]): void {
    this.discoveredMembers = members;
    for (let i = 0; i < members.length; i++) {
      const m = members[i]!;
      if (this.discoveryTimes[m.memberId] === undefined) {
        this.discoveryTimes[m.memberId] = this.lastSampleAt;
      }
    }
  }
  resize(): void {
    this.size = this.canvas.getBoundingClientRect().width;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(this.size * this.ratio);
    if (this.canvas.width !== pixels) this.canvas.width = pixels;
    if (this.canvas.height !== pixels) this.canvas.height = pixels;
    if (this.imprintCanvas) {
      if (this.imprintCanvas.width !== pixels) this.imprintCanvas.width = pixels;
      if (this.imprintCanvas.height !== pixels)
        this.imprintCanvas.height = pixels;
      this.imprintCacheCount = -1;
    }
    const tokens = getComputedStyle(this.canvas);
    const color = (name: string) => tokens.getPropertyValue(`--${name}`).trim();
    this.panel = color('panel');
    this.phosphor = color('phosphor');
    this.amber = color('amber');
    this.community = color('community');
    this.temporaryWallColors = wallFadeColors(this.panel, this.phosphor);
    this.permanentWallColors = wallFadeColors(color('imprint'), this.phosphor);
    this.mirror = color('mirror');
    this.highlight = color('text');
    this.muted = color('muted') || this.highlight;
    this.ringOpacity = Number(color('echo-ring-opacity'));
    this.ringWidth = Number(color('echo-ring-width'));
    if (this.size > 0 && typeof Path2D !== 'undefined') {
      const margin = this.size * 0.045;
      const cell = (this.size - 2 * margin) / this.maze.width;
      const dot = Math.max(1.6, Math.min(3.2, cell * 0.075));
      const half = dot * 0.5;
      const parts: string[] = [];
      for (let y = 0; y < this.maze.height; y++) {
        const cy = (margin + (y + 0.5) * cell).toFixed(1);
        for (let x = 0; x < this.maze.width; x++) {
          const cx = (margin + (x + 0.5) * cell - half).toFixed(1);
          parts.push(`M${cx} ${cy}l${half.toFixed(1)} -${half.toFixed(1)}l${half.toFixed(1)} ${half.toFixed(1)}l-${half.toFixed(1)} ${half.toFixed(1)}z`);
        }
      }
      this.floorDots = new Path2D(parts.join(''));
    } else {
      this.floorDots = null;
    }
  }
  dispose(): void {
    this.visuals.clear();
  }
  draw(
    snapshot: GameSnapshot,
    now: number,
    reducedMotion: boolean,
    visualState?: VisualLocomotionState
  ): boolean {
    const context = this.context;
    const size = this.size;
    const maze = this.maze;
    if (!context || !size) return false;
    const frameDt = Number.isFinite(this.lastDrawAt)
      ? Math.min(Math.max(0, now - this.lastDrawAt), gameConfig.joystick.maxVisualDtMs)
      : 16;
    this.lastDrawAt = now;
    this.lastSampleAt = now;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    this.visuals.update(snapshot.pulses, now, reducedMotion);
    const margin = size * 0.045;
    const cell = (size - 2 * margin) / maze.width;
    context.fillStyle = this.panel;
    context.fillRect(0, 0, size, size);
    if (this.floorDots) {
      context.fillStyle = this.muted;
      context.globalAlpha = 0.14;
      context.fill(this.floorDots);
      context.globalAlpha = 1;
    }
    if (this.previousImprints !== snapshot.imprints) {
      this.previousImprints = snapshot.imprints;
      this.imprintTimes.fill(Infinity);
      for (let i = 0; i < snapshot.imprints.length; i++) {
        const imprint = snapshot.imprints[i]!;
        const index = this.visuals.wallIndex(imprint.wallId);
        if (index !== undefined) this.imprintTimes[index] = imprint.arrivedAtMs;
      }
      this.nextImprintAtMs = -Infinity;
      this.imprintCacheCount = -1;
    }
    if (now >= this.nextImprintAtMs) {
      let count = 0;
      let next = Infinity;
      for (let i = 0; i < this.imprintTimes.length; i++) {
        const t = this.imprintTimes[i]!;
        if (t <= now) this.permanentIndices[count++] = i;
        else if (t < next) next = t;
      }
      this.permanentCount = count;
      this.nextImprintAtMs = next;
    }
    context.globalAlpha = 1;
    if (
      this.visuals.visibleCount === 0 &&
      this.imprintCanvas &&
      this.imprintContext
    ) {
      if (this.imprintCacheCount !== this.permanentCount) {
        this.imprintContext.setTransform(1, 0, 0, 1, 0, 0);
        this.imprintContext.clearRect(
          0,
          0,
          this.imprintCanvas.width,
          this.imprintCanvas.height
        );
        this.imprintContext.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
        drawPermanentWalls(
          this.imprintContext,
          this.visuals,
          this.permanentIndices,
          this.permanentCount,
          margin,
          cell,
          this.panel,
          this.permanentWallColors[0]!
        );
        this.imprintCacheCount = this.permanentCount;
      }
      if (this.permanentCount > 0) {
        context.drawImage(this.imprintCanvas, 0, 0, size, size);
      }
    } else if (this.visuals.visibleCount > 0 || this.permanentCount > 0) {
      drawCorridorWalls(
        context,
        this.visuals,
        this.imprintTimes,
        now,
        margin,
        cell,
        this.panel,
        this.temporaryWallColors,
        this.permanentWallColors,
        this.permanentIndices,
        this.permanentCount
      );
    }
    context.strokeStyle = this.phosphor;
    context.lineCap = 'round';
    if (!reducedMotion) {
      context.save();
      context.beginPath();
      context.rect(margin, margin, size - 2 * margin, size - 2 * margin);
      context.clip();
      for (let i = 0; i < this.visuals.rings.activeCount; i++) {
        const pulse = this.visuals.rings.at(i).pulse!;
        if (!isExpanding(pulse, now, this.rules.expansionMs)) continue;
        const progress = (now - pulse.startedAtMs) / this.rules.expansionMs;
        const radius = progress * cell * this.rules.sonarRangeCells;
        const cx = margin + (pulse.origin.x + 0.5) * cell;
        const cy = margin + (pulse.origin.y + 0.5) * cell;
        context.strokeStyle = this.phosphor;
        context.globalAlpha = (1 - progress) * this.ringOpacity;
        context.lineWidth = this.ringWidth;
        context.beginPath();
        context.arc(cx, cy, radius, 0, Math.PI * 2);
        context.stroke();
        if (radius > 2) {
          context.strokeStyle = this.highlight;
          context.globalAlpha = (1 - progress) * this.ringOpacity * 0.65;
          context.lineWidth = Math.max(0.8, this.ringWidth * 0.45);
          context.beginPath();
          context.arc(cx, cy, radius - 0.7, 0, Math.PI * 2);
          context.stroke();
        }
      }
      context.restore();
    }
    this.mirrorLight.fill(0);
    context.strokeStyle = this.mirror;
    context.lineWidth = 1.5;
    for (const pulse of snapshot.pulses)
      for (const segment of pulse.result.reflectedSegments) {
        const age =
          now -
          pulse.startedAtMs -
          segment.distanceUnits * gameConfig.sonarStepMs;
        if (age < 0 || age >= this.rules.revealHoldMs + gameConfig.revealFadeMs)
          continue;
        context.globalAlpha =
          reducedMotion || age <= this.rules.revealHoldMs
            ? 1
            : 1 - (age - this.rules.revealHoldMs) / gameConfig.revealFadeMs;
        const direction = offsets[segment.direction];
        const turn = segment.turn;
        if (turn && age < gameConfig.mirrorHighlightMs) {
          const index = segment.cell.y * maze.width + segment.cell.x;
          const light = reducedMotion
            ? 1
            : 1 - age / gameConfig.mirrorHighlightMs;
          this.mirrorLight[index] = Math.max(this.mirrorLight[index]!, light);
        }
        const lane = segment.lane / mirrorCellUnits;
        const cx = turn
          ? turn.x / mirrorCellUnits
          : direction.x === 0
            ? lane
            : 0.5;
        const cy = turn
          ? turn.y / mirrorCellUnits
          : direction.y === 0
            ? lane
            : 0.5;
        const x = margin + (segment.cell.x + cx) * cell;
        const y = margin + (segment.cell.y + cy) * cell;
        const dx = direction.x * cell * 0.2,
          dy = direction.y * cell * 0.2;
        context.beginPath();
        context.moveTo(turn ? x : x - dx, turn ? y : y - dy);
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
    for (const tile of snapshot.mirrors) {
      if (now < tile.arrivedAtMs) continue;
      const { position, mount } = tile;
      const x = margin + (position.x + mount.x / mirrorCellUnits) * cell;
      const y = margin + (position.y + mount.y / mirrorCellUnits) * cell;
      const halfLength = cell * (3 / mirrorCellUnits) * Math.SQRT2;
      const depth = cell * 0.13;
      context.save();
      context.translate(x, y);
      context.rotate(mount.orientation === '/' ? -Math.PI / 4 : Math.PI / 4);
      context.fillStyle = this.phosphor;
      context.fillRect(-halfLength, -depth / 2, halfLength * 2, depth);
      context.fillStyle = this.mirror;
      context.fillRect(
        -halfLength + depth * 0.32,
        -depth * 0.3,
        halfLength * 2 - depth * 0.64,
        depth * 0.6
      );
      context.fillStyle = this.highlight;
      context.fillRect(
        -halfLength * 0.64,
        -depth * 0.32,
        halfLength * 0.55,
        depth * 0.24
      );
      const light = this.mirrorLight[position.y * maze.width + position.x]!;
      if (light > 0) {
        context.globalAlpha = light;
        context.fillRect(
          -halfLength + depth * 0.32,
          -depth * 0.3,
          halfLength * 2 - depth * 0.64,
          depth * 0.6
        );
      }
      context.restore();
    }
    const exitX = margin + (maze.exit.x + 0.5) * cell;
    const exitY = margin + (maze.exit.y + 0.5) * cell;
    const { step, position } = snapshot;
    const syntheticStep =
      !visualState ||
      (!visualState.moving &&
        step !== null &&
        visualState.position.x === step.from.x &&
        visualState.position.y === step.from.y &&
        now > step.startedAtMs);
    let drawX: number;
    let drawY: number;
    let stride: number;
    let lean: number;
    let togetherProgress: number;
    let stillAnimating: boolean;

    if (reducedMotion) {
      this.walkBlend = 0;
      drawX = position.x;
      drawY = position.y;
      stride = 0;
      lean = 0;
      togetherProgress = 1;
      stillAnimating = false;
    } else if (syntheticStep) {
      const progress = stepProgress(step, now, false);
      const from = step?.from ?? position;
      drawX = from.x + (position.x - from.x) * progress;
      drawY = from.y + (position.y - from.y) * progress;
      const walking = progress < 1 ? Math.sin(Math.PI * progress) : 0;
      stride = snapshot.steps % 2 === 0 ? walking : -walking;
      lean = walking * (position.x - from.x);
      togetherProgress = progress;
      stillAnimating = progress < 1;
    } else {
      drawX = visualState.position.x;
      drawY = visualState.position.y;
      if (visualState.moving) {
        this.walkBlend = Math.min(1, this.walkBlend + frameDt / 65);
      } else {
        this.walkBlend = Math.max(0, this.walkBlend - frameDt / 90);
      }
      const phase = visualState.walkDistance * Math.PI * 2;
      stride = Math.sin(phase) * this.walkBlend;
      lean = visualState.facingX * this.walkBlend;
      togetherProgress = visualState.moving ? 0.5 : 1;
      stillAnimating = visualState.moving || this.walkBlend > 0;
    }

    const x = margin + (drawX + 0.5) * cell;
    const y = margin + (drawY + 0.5) * cell;
    const together =
      !this.hideExitPartner && snapshot.phase === 'won' ? togetherProgress : 0;
    const spacing = together * cell * 0.16;
    const scale = cell * (0.048 - together * 0.008);
    const breath = reducedMotion ? 0 : Math.sin((now * Math.PI) / 1500);
    const playerBlink =
      !reducedMotion && !stillAnimating && now % 3800 < 130;
    const partnerBlink = !reducedMotion && (now + 1700) % 4100 < 130;
    let overlapsDiscovered = false;
    if (!this.hideExitPartner) {
      const px = exitX + spacing;
      context.save();
      context.fillStyle = this.amber;
      context.globalAlpha = 0.08 + together * 0.08;
      context.beginPath();
      context.arc(px, exitY, cell * 0.85, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 0.14 + together * 0.08;
      context.beginPath();
      context.arc(px, exitY, cell * 0.5, 0, Math.PI * 2);
      context.fill();
      context.restore();
      this.figures.draw(
        context,
        px,
        exitY,
        scale,
        this.amber,
        this.characters.partner,
        true,
        0,
        -breath,
        0,
        partnerBlink,
        together
      );
    } else {
      for (let i = 0; i < this.discoveredMembers.length; i++) {
        const member = this.discoveredMembers[i]!;
        const mx = margin + (member.position.x + 0.5) * cell;
        const my = margin + (member.position.y + 0.5) * cell;
        const overlaps =
          member.position.x === position.x && member.position.y === position.y;
        if (overlaps) overlapsDiscovered = true;
        const startedAt = this.discoveryTimes[member.memberId];
        const discProgress =
          !reducedMotion && startedAt !== undefined && now - startedAt < 900
            ? Math.max(0, (now - startedAt) / 900)
            : undefined;
        if (discProgress !== undefined) stillAnimating = true;
        this.figures.drawFamilyMember(
          context,
          mx + (overlaps ? cell * 0.16 : 0),
          my,
          scale * 0.94,
          this.community,
          member.memberId,
          -breath,
          partnerBlink,
          discProgress
        );
      }
    }
    const playerShift = overlapsDiscovered ? cell * 0.16 : spacing;
    const playerDrawX = x - playerShift;
    context.save();
    context.fillStyle = this.phosphor;
    context.globalAlpha = 0.08;
    context.beginPath();
    context.arc(playerDrawX, y, cell * 0.85, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 0.14;
    context.beginPath();
    context.arc(playerDrawX, y, cell * 0.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    this.figures.draw(
      context,
      playerDrawX,
      y,
      scale,
      this.phosphor,
      this.characters.player,
      false,
      stride,
      breath,
      lean,
      playerBlink,
      together
    );
    return stillAnimating;
  }
}
