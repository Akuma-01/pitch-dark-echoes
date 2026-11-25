import { describe, expect, it } from 'vitest';
import { GameController } from '../../src/client/game/GameController';
import { stepProgress } from '../../src/client/game/GameCanvas';
import { movementKey } from '../../src/client/game/keyboard';
import { createFixedMaze } from '../../src/shared/maze/fixedMaze';
import { testMaze } from '../helpers/maze';
import { gameConfig } from '../../src/shared/config/gameConfig';
import type { Direction } from '../../src/shared/types/maze';

describe('discrete input and controller lifecycle', () => {
  it('interpolates one accepted step and shows the logical destination immediately in reduced motion', () => {
    const step = { from: { x: 1, y: 1 }, startedAtMs: 100, durationMs: 150 };
    expect(
      [90, 100, 175, 250, 290].map((time) => stepProgress(step, time, false))
    ).toEqual([0, 0, 0.5, 1, 1]);
    expect(stepProgress(step, 100, true)).toBe(1);
    expect(stepProgress(null, 100, false)).toBe(1);
  });
  it('walks while held, prioritizes the last direction, and stops on release', () => {
    let now = 0;
    const game = new GameController(testMaze(6, 4), () => now);
    const advance = (ms: number) => game.advance((now += ms));
    game.holdMovement('KeyD', 'E');
    game.holdMovement('KeyD', 'E');
    advance(150);
    expect(game.getSnapshot().position).toEqual({ x: 2, y: 0 });
    game.holdMovement(4, 'S');
    advance(149);
    expect(game.getSnapshot().steps).toBe(2);
    advance(1);
    expect(game.getSnapshot().position).toEqual({ x: 2, y: 1 });
    game.releaseMovement(4);
    advance(150);
    expect(game.getSnapshot().position).toEqual({ x: 3, y: 1 });
    game.releaseMovement('KeyD');
    advance(3000);
    expect(game.getSnapshot().attempts).toBe(4);
    game.holdMovement(5, 'W');
    game.releaseMovement(5);
    advance(300);
    expect(game.getSnapshot().attempts).toBe(5);
  });
  it('checks every held attempt at a wall and never catches up missed frames in a burst', () => {
    let now = 0;
    const game = new GameController(testMaze(4, 2, ['V:2:0']), () => now);
    const log: string[] = [];
    game.setActionListener((action) => {
      if (action.type === 'move') log.push(action.direction);
    });
    game.holdMovement(1, 'E');
    game.advance((now = 150));
    game.advance((now = 2120));
    expect(game.getSnapshot()).toMatchObject({
      position: { x: 1, y: 0 },
      attempts: 3,
      steps: 1,
      step: null,
    });
    game.clearMovement();
    game.advance((now = 2420));
    expect(log).toEqual(['E', 'E', 'E']);
  });
  it('finishes a slowed visual step before the next legal turn as sonar expires', () => {
    let now = 0;
    const game = new GameController(testMaze(5, 3), () => now);
    game.sendEcho();
    now = 515;
    game.holdMovement('KeyD', 'E');
    expect(game.getSnapshot().step).toEqual({
      from: { x: 0, y: 0 },
      startedAtMs: 515,
      durationMs: 205,
    });
    game.holdMovement('KeyS', 'S');
    game.advance((now = 719));
    expect(game.getSnapshot().steps).toBe(1);
    game.advance((now = 720));
    expect(game.getSnapshot().step).toEqual({
      from: { x: 1, y: 0 },
      startedAtMs: 720,
      durationMs: 150,
    });
    expect(game.getSnapshot().position).toEqual({ x: 1, y: 1 });
  });
  it('throttles rapid input including collisions and allows the next deliberate step', () => {
    let now = 0;
    const controller = new GameController(createFixedMaze(), () => now);
    controller.move('N');
    controller.move('E');
    expect(controller.getSnapshot()).toMatchObject({
      attempts: 1,
      steps: 0,
      feedback: 'collision',
    });
    now = gameConfig.moveCooldownMs;
    controller.move('E');
    expect(controller.getSnapshot()).toMatchObject({
      attempts: 2,
      steps: 1,
      position: { x: 1, y: 0 },
    });
  });
  it('locks movement after exit and resets all run-local state', () => {
    let now = 0;
    const controller = new GameController(createFixedMaze(), () => now);
    const route: Direction[] = [
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
      'E',
      'S',
    ];
    for (const direction of route) {
      controller.move(direction);
      now += gameConfig.moveCooldownMs;
    }
    expect(controller.getSnapshot()).toMatchObject({ phase: 'won', steps: 10 });
    controller.move('N');
    expect(controller.getSnapshot().position).toEqual({ x: 5, y: 5 });
    controller.reset();
    controller.move('E');
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'playing',
      steps: 1,
      attempts: 1,
    });
  });
  it('unsubscribes listeners and keeps snapshots stable between actions', () => {
    const controller = new GameController(createFixedMaze(), () => 0);
    let calls = 0;
    const remove = controller.subscribe(() => {
      calls++;
    });
    expect(controller.getSnapshot()).toBe(controller.getSnapshot());
    controller.move('E');
    remove();
    controller.reset();
    expect(calls).toBe(1);
  });
  it('ignores repeat, text editing, and modified keyboard shortcuts', () => {
    const key = {
      key: 'ArrowUp',
      repeat: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
    };
    expect(movementKey(key, false)).toBe('N');
    expect(movementKey({ ...key, key: 'D' }, false)).toBe('E');
    expect(movementKey({ ...key, repeat: true }, false)).toBeUndefined();
    expect(movementKey(key, true)).toBeUndefined();
    expect(movementKey({ ...key, ctrlKey: true }, false)).toBeUndefined();
    expect(movementKey({ ...key, key: 'Tab' }, false)).toBeUndefined();
  });
});
