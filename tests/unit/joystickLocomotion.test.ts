import { describe, expect, it } from 'vitest';
import { GameController } from '../../src/client/game/GameController';
import { resolveJoystickInput } from '../../src/client/game/joystick';
import { generateChallenge } from '../../src/server/challenge/generateChallenge';
import { generateReunionRound } from '../../src/server/reunion/reunionService';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { testMaze } from '../helpers/maze';

describe('virtual joystick resolution', () => {
  const maxRadius = 32;

  it('enforces the central dead zone while keeping thumb offsets continuous', () => {
    const center = resolveJoystickInput(0, 0, maxRadius);
    expect(center).toEqual({
      direction: undefined,
      thumbX: 0,
      thumbY: 0,
      active: false,
    });

    const slight = resolveJoystickInput(3, 2, maxRadius);
    expect(slight.active).toBe(false);
    expect(slight.direction).toBeUndefined();
    expect(slight.thumbX).toBe(3);
    expect(slight.thumbY).toBe(2);
  });

  it('clamps thumb radially and snaps movement to the dominant cardinal axis', () => {
    const east = resolveJoystickInput(80, 15, maxRadius);
    expect(east.direction).toBe('E');
    expect(east.active).toBe(true);
    expect(Math.hypot(east.thumbX, east.thumbY)).toBeCloseTo(maxRadius, 5);

    expect(resolveJoystickInput(-40, 10, maxRadius).direction).toBe('W');
    expect(resolveJoystickInput(8, -40, maxRadius).direction).toBe('N');
    expect(resolveJoystickInput(8, 40, maxRadius).direction).toBe('S');
  });

  it('applies diagonal hysteresis to prevent flickering and flips cleanly on decisive turns', () => {
    // Near 45 degrees (dy slightly larger than dx, within ~10 deg band): holds previous E.
    const nearDiagonal = resolveJoystickInput(20, 21, maxRadius, 'E');
    expect(nearDiagonal.direction).toBe('E');

    // Beyond hysteresis threshold: switches cleanly to S.
    const decisiveSouth = resolveJoystickInput(20, 26, maxRadius, 'E');
    expect(decisiveSouth.direction).toBe('S');

    // Opposite direction switches immediately.
    const reverseWest = resolveJoystickInput(-24, 5, maxRadius, 'E');
    expect(reverseWest.direction).toBe('W');
  });
});

describe('continuous locomotion and procedural walking state', () => {
  it('moves continuously across straight corridors at consistent speed across frame rates', () => {
    const runAtFrameInterval = (frameMs: number) => {
      let now = 0;
      const game = new GameController(testMaze(8, 2), () => now);
      game.holdMovement('joystick', 'E');
      const positions: number[] = [];
      for (let t = frameMs; t <= 450; t += frameMs) {
        now = t;
        game.advance(now);
        positions.push(game.getVisualState().position.x);
      }
      return {
        finalPos: game.getVisualState().position,
        walkDistance: game.getVisualState().walkDistance,
        logicalX: game.getSnapshot().position.x,
        positions,
      };
    };

    const hz60 = runAtFrameInterval(16);
    const hz120 = runAtFrameInterval(8);
    const hz30 = runAtFrameInterval(32);

    // All refresh rates travel smoothly through ~3 cells in 450ms (150ms/cell) without cell-boundary stalls.
    expect(hz60.finalPos.x).toBeGreaterThan(2.5);
    expect(hz120.finalPos.x).toBeGreaterThan(2.5);
    expect(hz30.finalPos.x).toBeGreaterThan(2.5);
    expect(hz60.walkDistance).toBeCloseTo(hz60.finalPos.x, 4);
    expect(hz120.walkDistance).toBeCloseTo(hz120.finalPos.x, 4);

    // Every consecutive frame advances monotonically without pauses at cell centers (1.0, 2.0).
    for (let i = 1; i < hz60.positions.length; i++) {
      expect(hz60.positions[i]!).toBeGreaterThan(hz60.positions[i - 1]!);
    }
  });

  it('turns corners along corridor waypoints without diagonal clipping and stops promptly on release', () => {
    let now = 0;
    const game = new GameController(testMaze(5, 5), () => now);
    game.holdMovement('joystick', 'E');
    for (let t = 16; t <= 144; t += 16) {
      now = t;
      game.advance(now);
    }
    // Switch joystick direction to South mid-stride.
    game.holdMovement('joystick', 'S');
    for (let t = 160; t <= 320; t += 16) {
      now = t;
      game.advance(now);
      const vis = game.getVisualState().position;
      // Either still finishing x toward 1.0 with y=0, or already aligned at x=1.0 moving South.
      expect(vis.x === 1 || vis.y === 0).toBe(true);
    }
    expect(game.getVisualState().position.x).toBe(1);
    expect(game.getVisualState().position.y).toBeGreaterThan(0.5);

    // Release joystick: settles to current authoritative cell and stops moving.
    game.releaseMovement('joystick');
    const logicalTarget = game.getSnapshot().position;
    for (let i = 0; i < 20; i++) {
      now += 16;
      game.advance(now);
    }
    expect(game.getVisualState().position).toEqual(logicalTarget);
    expect(game.getVisualState().moving).toBe(false);
  });

  it('stops walking distance immediately when blocked by a wall and slows during sonar expansion', () => {
    let now = 0;
    const game = new GameController(testMaze(4, 2, ['V:1:0']), () => now);
    // Wall blocks East at x=0.
    game.holdMovement('joystick', 'E');
    for (let t = 16; t <= 320; t += 16) {
      now = t;
      game.advance(now);
    }
    expect(game.getSnapshot().position).toEqual({ x: 0, y: 0 });
    expect(game.getVisualState().position).toEqual({ x: 0, y: 0 });
    expect(game.getVisualState().walkDistance).toBe(0);
    expect(game.getVisualState().moving).toBe(false);

    // Now walk South while firing an echo simultaneously: movement slows to 55%.
    game.releaseMovement('joystick');
    now += gameConfig.moveCooldownMs;
    game.advance(now);
    expect(game.sendEcho()).toBe(true);
    expect(game.getSnapshot().pulseCount).toBe(1);
    game.holdMovement('joystick', 'S');
    const startSouth = now;
    for (let t = startSouth + 16; t <= startSouth + 240; t += 16) {
      now = t;
      game.advance(now);
    }
    const slowedDist = game.getVisualState().walkDistance;
    expect(slowedDist).toBeGreaterThan(0.4);
    expect(slowedDist).toBeLessThan(1.0);
  });

  it('clamps large frame deltas after backgrounding and supports Easy, Medium, Hard, and Reunion', () => {
    let now = 0;
    const game = new GameController(testMaze(10, 2), () => now);
    game.holdMovement('joystick', 'E');
    // Simulate a 3-second WebView background gap.
    now = 3000;
    game.advance(now);
    expect(game.getVisualState().position.x).toBeLessThanOrEqual(
      gameConfig.joystick.maxVisualDtMs / gameConfig.moveCooldownMs + 0.01
    );
    game.clearMovement();
    expect(game.walkingInputActive).toBe(false);

    // Check compatibility across daily difficulties and Reunion maze.
    const daily = generateChallenge('2027-02-01', 'joystick-secret', 2);
    const dailyCtrl = new GameController(decodeMaze(daily.maze), () => 0);
    dailyCtrl.holdMovement('joystick', 'S');
    expect(dailyCtrl.getSnapshot().attempts).toBe(1);

    const reunion = generateReunionRound('reunion:1', 1, 1000, 'joystick-secret');
    const reunionCtrl = new GameController(decodeMaze(reunion.maze), () => 0, {
      stopAtExit: false,
    });
    reunionCtrl.holdMovement('joystick', 'E');
    expect(reunionCtrl.getSnapshot().attempts).toBe(1);
    expect(reunionCtrl.getSnapshot().phase).toBe('playing');
  });
});

describe('combined control vector steering', () => {
  it('keeps diagonal speed equal to straight movement and slides along blocked walls', () => {
    const runStraight = () => {
      let now = 0;
      const game = new GameController(testMaze(8, 8), () => now);
      game.setVectorMovement('combined', { x: 1, y: 0 });
      for (let t = 16; t <= 480; t += 16) {
        now = t;
        game.advance(now);
      }
      return {
        walkDistance: game.getVisualState().walkDistance,
        pos: game.getVisualState().position,
      };
    };

    const runDiagonal = () => {
      let now = 0;
      const game = new GameController(testMaze(8, 8), () => now);
      game.setVectorMovement('combined', { x: Math.SQRT1_2, y: Math.SQRT1_2 });
      for (let t = 16; t <= 480; t += 16) {
        now = t;
        game.advance(now);
      }
      return {
        walkDistance: game.getVisualState().walkDistance,
        pos: game.getVisualState().position,
      };
    };

    const straight = runStraight();
    const diagonal = runDiagonal();
    expect(diagonal.walkDistance).toBeCloseTo(straight.walkDistance, 2);
    expect(diagonal.pos.x).toBeGreaterThan(0.9);
    expect(diagonal.pos.y).toBeGreaterThan(0.9);

    // Wall blocks South all along row 0 while East is open: diagonal SE slides smoothly East.
    let now = 0;
    const sliding = new GameController(
      testMaze(8, 4, ['H:0:1', 'H:1:1', 'H:2:1', 'H:3:1', 'H:4:1']),
      () => now
    );
    sliding.setVectorMovement('combined', { x: Math.SQRT1_2, y: Math.SQRT1_2 });
    for (let t = 16; t <= 480; t += 16) {
      now = t;
      sliding.advance(now);
    }
    expect(sliding.getSnapshot().position.y).toBe(0);
    expect(sliding.getSnapshot().position.x).toBeGreaterThanOrEqual(2);
    expect(sliding.getVisualState().position.x).toBeGreaterThan(2);

    // Clearing vector stops active movement immediately on the next frame.
    const posAtRelease = { ...sliding.getSnapshot().position };
    sliding.setVectorMovement('combined', null);
    for (let i = 0; i < 15; i++) {
      now += 16;
      sliding.advance(now);
    }
    expect(sliding.walkingInputActive).toBe(false);
    expect(sliding.getVisualState().moving).toBe(false);
    expect(sliding.getVisualState().position).toEqual(posAtRelease);
  });
});
