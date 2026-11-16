import { describe, expect, it } from 'vitest';
import { GameController } from '../../src/client/game/GameController';
import {
  expansionMs,
  pulseLifetimeMs,
  visibleWalls,
} from '../../src/client/game/sonarVisibility';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { testMaze } from '../helpers/maze';

describe('pulse lifecycle and presentation', () => {
  it('keeps pulses anchored and applies one 55% speed penalty, not stacked penalties', () => {
    let now = 0;
    const game = new GameController(testMaze(10, 1), () => now);
    game.move('E');
    game.sendEcho();
    const first = game.getSnapshot().pulses[0]!;
    now = gameConfig.moveCooldownMs;
    game.move('E');
    expect(game.getSnapshot().position.x).toBe(1);
    now = Math.ceil(
      (gameConfig.moveCooldownMs * 100) / gameConfig.sonarMovementPercent
    );
    game.move('E');
    expect(game.getSnapshot().position.x).toBe(2);
    now = gameConfig.sonarCooldownMs;
    game.sendEcho();
    now = 546;
    game.move('E');
    expect(game.getSnapshot().position.x).toBe(3);
    expect(first.origin).toEqual({ x: 1, y: 0 });
    expect(game.getSnapshot().pulses[1]!.origin).toEqual({ x: 2, y: 0 });
    now = expansionMs + gameConfig.sonarCooldownMs;
    game.advance(now);
    expect(game.getSnapshot().expanding).toBe(false);
    game.move('E');
    now += gameConfig.moveCooldownMs;
    game.move('E');
    expect(game.getSnapshot().position.x).toBe(5);
  });
  it('reveals on arrival, fades, and expires without leaking walls from collisions', () => {
    let now = 0;
    const game = new GameController(testMaze(5, 1), () => now);
    game.move('N');
    expect(visibleWalls(game.getSnapshot().pulses, now, false).size).toBe(0);
    game.sendEcho();
    const pulses = game.getSnapshot().pulses;
    expect(visibleWalls(pulses, 0, false).has('H:1:0')).toBe(false);
    expect(
      visibleWalls(pulses, gameConfig.sonarStepMs, false).get('H:1:0')
    ).toBe(1);
    now = gameConfig.revealHoldMs + gameConfig.revealFadeMs / 2;
    expect(visibleWalls(pulses, now, false).get('H:0:0')).toBe(0.5);
    expect(visibleWalls(pulses, now, true).get('H:0:0')).toBe(1);
    expect(
      visibleWalls(
        pulses,
        gameConfig.revealHoldMs + gameConfig.revealFadeMs,
        false
      ).has('H:0:0')
    ).toBe(false);
    now = pulseLifetimeMs;
    game.advance(now);
    expect(game.getSnapshot().pulses).toHaveLength(0);
  });
  it('allows unlimited pulses but rate-limits input, bounds retained visuals, and resets cleanly', () => {
    let now = 0;
    const game = new GameController(testMaze(4, 1), () => now);
    expect(game.sendEcho()).toBe(true);
    expect(game.sendEcho()).toBe(false);
    for (let i = 0; i < 100; i++) {
      now += gameConfig.sonarCooldownMs;
      game.sendEcho();
    }
    expect(game.getSnapshot().pulseCount).toBe(101);
    expect(game.getSnapshot().pulses.length).toBeLessThanOrEqual(
      Math.ceil(pulseLifetimeMs / gameConfig.sonarCooldownMs)
    );
    game.reset();
    expect(game.getSnapshot()).toMatchObject({
      pulseCount: 0,
      pulses: [],
      expanding: false,
    });
    expect(game.sendEcho()).toBe(true);
  });
  it('does not notify React on every frame', () => {
    const game = new GameController(testMaze(4, 1), () => 0);
    let changes = 0;
    game.subscribe(() => changes++);
    game.sendEcho();
    for (let frame = 1; frame < expansionMs; frame += 16) game.advance(frame);
    expect(changes).toBe(1);
    game.advance(expansionMs);
    expect(changes).toBe(2);
  });
  it('refreshes a wall from a later pulse without exposing it before arrival', () => {
    let now = 0;
    const game = new GameController(testMaze(5, 1), () => now);
    game.sendEcho();
    now = 1800;
    game.sendEcho();
    const pulses = game.getSnapshot().pulses;
    expect(visibleWalls(pulses, now, false).get('H:0:0')).toBe(1);
    now = gameConfig.revealHoldMs + gameConfig.revealFadeMs;
    expect(visibleWalls(pulses, now, false).get('H:0:0')).toBe(1);
  });
  it('cannot send echoes after completing the prototype', () => {
    const game = new GameController(testMaze(2, 1), () => 0);
    game.move('E');
    expect(game.sendEcho()).toBe(false);
    expect(game.getSnapshot().pulseCount).toBe(0);
  });
});
