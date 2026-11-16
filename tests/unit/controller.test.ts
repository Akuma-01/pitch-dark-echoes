import { describe, expect, it } from 'vitest';
import { GameController } from '../../src/client/game/GameController';
import { movementKey } from '../../src/client/game/keyboard';
import { createFixedMaze } from '../../src/shared/maze/fixedMaze';
import { gameConfig } from '../../src/shared/config/gameConfig';
import type { Direction } from '../../src/shared/types/maze';

describe('discrete input and controller lifecycle', () => {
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
