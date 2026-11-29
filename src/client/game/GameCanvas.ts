import type { Maze } from '../../shared/maze/compactMaze';
import { mirrorCellUnits } from '../../shared/maze/mirrorMount';
import { offsets } from '../../shared/maze/mazeIds';
import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import type { ReunionDiscovery } from '../../shared/reunion/types';

import type { GameSnapshot } from './GameController';
import { isExpanding } from './sonarVisibility';

import { SonarVisuals } from './SonarVisuals';
import { drawCorridorWalls, wallFadeColors } from './corridorWalls';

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
  private ringOpacity = 0;
  private ringWidth = 0;
  private discoveredMembers: readonly ReunionDiscovery[] = [];
  private readonly hideExitPartner: boolean;
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly maze: Maze,
    private readonly characters: Characters = defaultCharacters,
    options: { hideExitPartner?: boolean } = {}
  ) {
    this.hideExitPartner = options.hideExitPartner ?? false;
    this.context = canvas.getContext('2d');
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
    this.resize();
  }
  setDiscoveredMembers(members: readonly ReunionDiscovery[]): void {
    this.discoveredMembers = members;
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
    this.community = color('community');
    this.temporaryWallColors = wallFadeColors(this.panel, this.phosphor);
    this.permanentWallColors = wallFadeColors(color('imprint'), this.phosphor);
    this.mirror = color('mirror');
    this.highlight = color('text');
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
    drawCorridorWalls(
      context,
      this.visuals,
      this.imprintTimes,
      now,
      margin,
      cell,
      this.panel,
      this.temporaryWallColors,
      this.permanentWallColors
    );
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
        context.globalAlpha = (1 - progress) * this.ringOpacity;
        context.lineWidth = this.ringWidth;
        context.beginPath();
        context.arc(
          margin + (pulse.origin.x + 0.5) * cell,
          margin + (pulse.origin.y + 0.5) * cell,
          progress * cell * this.rules.sonarRangeCells,
          0,
          Math.PI * 2
        );
        context.stroke();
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
    const from = step?.from ?? position;
    const progress = stepProgress(step, now, reducedMotion);
    const x = margin + (from.x + (position.x - from.x) * progress + 0.5) * cell;
    const y = margin + (from.y + (position.y - from.y) * progress + 0.5) * cell;
    const together = !this.hideExitPartner && snapshot.phase === 'won' ? progress : 0;
    const spacing = together * cell * 0.18;
    const scale = cell * (0.046 - together * 0.007);
    const breath = reducedMotion ? 0 : Math.sin((now * Math.PI) / 1500);
    const walking = progress < 1 ? Math.sin(Math.PI * progress) : 0;
    const stride = snapshot.steps % 2 === 0 ? walking : -walking;
    if (!this.hideExitPartner) {
      this.figures.draw(
        context,
        exitX + spacing,
        exitY,
        scale,
        this.amber,
        this.characters.partner,
        true,
        0,
        -breath,
        0
      );
    } else {
      for (const member of this.discoveredMembers) {
        const mx = margin + (member.position.x + 0.5) * cell;
        const my = margin + (member.position.y + 0.5) * cell;
        const overlaps =
          member.position.x === position.x && member.position.y === position.y;
        this.figures.drawFamilyMember(
          context,
          mx + (overlaps ? cell * 0.16 : 0),
          my,
          scale * 0.92,
          this.community,
          member.memberId,
          -breath
        );
      }
    }
    const playerShift =
      this.hideExitPartner &&
      this.discoveredMembers.some(
        (m) => m.position.x === position.x && m.position.y === position.y
      )
        ? cell * 0.16
        : spacing;
    this.figures.draw(
      context,
      x - playerShift,
      y,
      scale,
      this.phosphor,
      this.characters.player,
      false,
      stride,
      breath,
      walking * (position.x - from.x)
    );
    return progress < 1;
  }
}
