import { describe, expect, it } from 'vitest';
import {
  compress,
  expand,
  validateActions,
  type Action,
} from '../../src/shared/runs/actions';
import { replay } from '../../src/shared/runs/replay';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { fixture, winning } from '../helpers/runFixture';
import { testMaze } from '../helpers/maze';
import { GameController } from '../../src/client/game/GameController';

describe('bounded RLE replay', () => {
  it('preserves a valid cooldown continuation after recovery during expansion', () => {
    const { maze } = fixture();
    let now = 10000;
    const game = new GameController(maze, () => now);
    game.restore([
      { type: 'sonar' },
      { type: 'move', direction: 'N', steps: 2 },
    ]);
    now += 272;
    game.move('N');
    expect(game.getSnapshot().attempts).toBe(2);
    now++;
    game.move('N');
    expect(game.getSnapshot().attempts).toBe(3);
    now = 10447;
    game.advance(now);
    expect(game.getSnapshot().expanding).toBe(false);
    game.move('N');
    expect(game.getSnapshot().attempts).toBe(4);
  });
  it('preserves order, splits long runs, and never merges through sonar', () => {
    const raw: Action[] = [
      ...Array.from({ length: 501 }, () => ({
        type: 'move' as const,
        direction: 'N' as const,
      })),
      { type: 'sonar' },
      { type: 'move', direction: 'N' },
    ];
    const packed = compress(raw);
    expect(packed).toEqual([
      { type: 'move', direction: 'N', steps: 500 },
      { type: 'move', direction: 'N', steps: 1 },
      { type: 'sonar' },
      { type: 'move', direction: 'N', steps: 1 },
    ]);
    expect(expand(packed)).toEqual(raw);
  });
  it('rejects malformed steps, directions, fields, entry/action/pulse budgets', () => {
    for (const steps of [
      0,
      -1,
      1.2,
      501,
      Infinity,
      NaN,
      Number.MAX_SAFE_INTEGER,
      '2',
    ])
      expect(() => expand([{ type: 'move', direction: 'N', steps }])).toThrow();
    for (const action of [
      { type: 'move', direction: 'Q', steps: 1 },
      { type: 'sonar', x: 0 },
      { type: 'move', direction: 'N', steps: 1, score: 1 },
      null,
    ])
      expect(() => expand([action])).toThrow();
    expect(() =>
      expand(
        Array.from({ length: gameConfig.run.maxEntries + 1 }, () => ({
          type: 'move',
          direction: 'N',
          steps: 1,
        }))
      )
    ).toThrow();
    expect(() =>
      expand(
        Array.from({ length: 41 }, () => ({
          type: 'move',
          direction: 'N',
          steps: 500,
        }))
      )
    ).toThrow();
    expect(() =>
      expand(
        Array.from({ length: gameConfig.run.maxPulses + 1 }, () => ({
          type: 'sonar',
        }))
      )
    ).toThrow();
    expect(validateActions(winning).count).toBe(11);
  });
  it('simulates every blocked attempt and derives cost, route and imprints', () => {
    const { maze } = fixture();
    const result = replay(maze, [
      { type: 'move', direction: 'N', steps: 6 },
      { type: 'sonar' },
      ...winning,
    ]);
    expect(result.collisions).toBe(6);
    expect(result.sonarPulses).toBe(2);
    expect(result.effectiveEchoCost).toBe(4);
    expect(result.completed).toBe(true);
    expect(result.walkedCellIds).toHaveLength(11);
    expect(result.imprintedWallIds.length).toBeGreaterThan(0);
    expect(() => replay(maze, [...winning, { type: 'sonar' }])).toThrow(
      'after completion'
    );
  });
  it('accounts for collision cooldown and waiting for the expanding pulse to end', () => {
    const { maze } = fixture();
    const a = replay(maze, [
      { type: 'sonar' },
      { type: 'move', direction: 'N', steps: 4 },
    ]);
    expect(a.minimumTimeMs).toBe(720); // 0, 273, 546, then 720 (not 819).
    expect(
      replay(maze, [{ type: 'move', direction: 'N', steps: 4 }]).minimumTimeMs
    ).toBe(450);
    expect(
      replay(maze, [{ type: 'sonar' }, { type: 'sonar' }, { type: 'sonar' }])
        .minimumTimeMs
    ).toBe(600);
  });
  it('never rejects sampled legitimate controller schedules', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let now = 0,
        state = seed;
      const { maze } = fixture(),
        game = new GameController(maze, () => now);
      const actions: Action[] = [];
      game.setActionListener((a) => actions.push(a));
      for (let i = 0; i < 100; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        now += state % 400;
        if (state % 3) game.move('N');
        else game.sendEcho();
      }
      expect(replay(maze, compress(actions)).minimumTimeMs).toBeLessThanOrEqual(
        now
      );
    }
  });
  it('enforces an operation budget independently of payload limits', () => {
    expect(() =>
      replay(
        testMaze(64, 64),
        Array.from({ length: 30 }, () => ({ type: 'sonar' }))
      )
    ).toThrow('Replay budget');
  });
  it('restores position and permanent discovery history without replaying input callbacks', () => {
    let now = 10000;
    const { maze } = fixture();
    const game = new GameController(maze, () => now);
    const actions = compress([
      { type: 'sonar' },
      { type: 'sonar' },
      { type: 'move', direction: 'E' },
    ]);
    game.restore(actions);
    const restored = game.getSnapshot();
    expect(restored.position).toEqual({ x: 1, y: 0 });
    expect(restored.pulseCount).toBe(2);
    expect(restored.imprints.length).toBeGreaterThan(0);
    now += 1000;
    game.sendEcho();
    expect(game.getSnapshot().pulseCount).toBe(3);
    expect(game.getSnapshot().imprints.length).toBeGreaterThanOrEqual(
      restored.imprints.length
    );
  });
});
