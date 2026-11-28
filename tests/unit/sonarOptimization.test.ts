import { describe, expect, it } from 'vitest';
import { ObjectPool } from '../../src/client/game/ObjectPool';
import { SonarVisuals } from '../../src/client/game/SonarVisuals';
import {
  SonarComputer,
  type SonarWorkerPort,
} from '../../src/client/game/SonarComputer';
import {
  createSonarHandler,
  type SonarRequest,
  type SonarReply,
} from '../../src/client/game/sonarWorkerProtocol';
import { GameController } from '../../src/client/game/GameController';
import {
  visibleWalls,
  type Pulse,
} from '../../src/client/game/sonarVisibility';
import { toCompactMaze } from '../../src/shared/maze/compactMaze';
import { createFixedMaze } from '../../src/shared/maze/fixedMaze';
import { traceSonar } from '../../src/shared/sonar/traceSonar';
import {
  dailyV2,
  difficulties,
  gameConfig,
} from '../../src/shared/config/gameConfig';
import { testMaze } from '../helpers/maze';

class WorkerDouble implements SonarWorkerPort {
  onmessage: SonarWorkerPort['onmessage'] = null;
  onerror: SonarWorkerPort['onerror'] = null;
  onmessageerror: SonarWorkerPort['onmessageerror'] = null;
  messages: SonarRequest[] = [];
  terminated = false;
  handle = createSonarHandler();
  postMessage(message: SonarRequest) {
    this.messages.push(structuredClone(message));
  }
  terminate() {
    this.terminated = true;
  }
  flush() {
    const message = this.messages.shift();
    if (!message) return;
    const reply = this.handle(message);
    if (reply) this.onmessage?.({ data: reply } as MessageEvent<SonarReply>);
  }
}

describe('sonar worker', () => {
  it.each(difficulties)(
    'uses the published %s range for pending and cached traces',
    (difficulty) => {
      const profile = dailyV2.profiles[difficulty];
      const maze = {
        ...toCompactMaze(testMaze(profile.width, profile.height)),
        difficulty,
        rulesVersion: 4 as const,
        generatorVersion: 2,
      };
      const worker = new WorkerDouble();
      const computer = new SonarComputer(maze, () => worker);
      computer.prepare(maze.start);
      expect(worker.messages[1]).toMatchObject({
        range: profile.sonarRangeCells,
      });
      const expected = traceSonar(maze, maze.start, profile.sonarRangeCells);
      expect(computer.trace(maze.start)).toEqual(expected);
      worker.flush();
      worker.flush();
      expect(computer.trace(maze.start)).toEqual(expected);
      computer.dispose();
    }
  );

  it('executes the shared tracer for every cell, including mirrors', () => {
    const maze = toCompactMaze(
      testMaze(5, 4, ['H:2:2'], { 'C:1:1': '/', 'C:3:1': '\\' })
    );
    const handle = createSonarHandler();
    expect(() =>
      handle({ type: 'trace', id: 0, origin: maze.start, range: 6 })
    ).toThrow();
    handle({ type: 'init', maze: structuredClone(maze) });
    for (let y = 0; y < maze.height; y++)
      for (let x = 0; x < maze.width; x++) {
        for (let range = 0; range <= 8; range++) {
          expect(
            handle({ type: 'trace', id: 7, origin: { x, y }, range })
          ).toEqual({ id: 7, result: traceSonar(maze, { x, y }, range) });
        }
      }
  });
  it('preserves immediate activation and caches worker results without detaching the maze', () => {
    const maze = toCompactMaze(createFixedMaze());
    const worker = new WorkerDouble();
    const computer = new SonarComputer(maze, () => worker);
    const controller = new GameController(maze, () => 123);
    controller.setSonarComputer(computer);
    expect(controller.sendEcho()).toBe(true);
    const pulse = controller.getSnapshot().pulses[0]!;
    expect(pulse.startedAtMs).toBe(123);
    expect(pulse.result).toEqual(
      traceSonar(maze, maze.start, gameConfig.sonarRangeCells)
    );
    worker.flush();
    worker.flush();
    expect(computer.trace(maze.start)).toEqual(pulse.result);
    expect(computer.trace(maze.start)).toBe(computer.trace(maze.start));
    expect(maze.cells.byteLength).toBe(36);
    controller.reset();
    expect(controller.sendEcho()).toBe(true);
    expect(controller.getSnapshot().pulses[0]!.result).toEqual(pulse.result);
  });
  it('bounds pending work and ignores mismatched replies after movement', () => {
    const maze = toCompactMaze(createFixedMaze());
    const worker = new WorkerDouble();
    const computer = new SonarComputer(maze, () => worker);
    computer.prepare(maze.start);
    for (let i = 0; i < 100; i++) computer.prepare({ x: 1, y: 1 });
    expect(worker.messages).toHaveLength(2);
    worker.onmessage?.(
      new MessageEvent<SonarReply>('message', {
        data: {
          id: 999,
          result: { wallArrivalData: [], reflectedSegments: [] },
        },
      })
    );
    worker.flush();
    worker.flush();
    expect(worker.messages).toHaveLength(1);
    const expected = traceSonar(
      maze,
      { x: 1, y: 1 },
      gameConfig.sonarRangeCells
    );
    expect(computer.trace({ x: 1, y: 1 })).toEqual(expected);
    worker.flush();
    expect(computer.trace({ x: 1, y: 1 })).toEqual(expected);
    computer.dispose();
    expect(worker.terminated).toBe(true);
    expect(worker.onmessage).toBeNull();
    expect(computer.trace(maze.start)).toEqual(
      traceSonar(maze, maze.start, gameConfig.sonarRangeCells)
    );
  });
  it('falls back for unsupported, blocked, failed and unresponsive workers', () => {
    const maze = createFixedMaze();
    const expected = traceSonar(maze, maze.start, gameConfig.sonarRangeCells);
    expect(
      new SonarComputer(maze, () => {
        throw new Error('CSP');
      }).trace(maze.start)
    ).toEqual(expected);
    for (const event of ['onerror', 'onmessageerror'] as const) {
      const worker = new WorkerDouble();
      const computer = new SonarComputer(maze, () => worker);
      computer.prepare(maze.start);
      expect(computer.trace(maze.start)).toEqual(expected);
      if (event === 'onerror')
        worker.onerror?.(new Event('error') as ErrorEvent);
      else worker.onmessageerror?.(new MessageEvent('error'));
      expect(worker.terminated).toBe(true);
      expect(computer.trace(maze.start)).toEqual(expected);
    }
    const broken = new WorkerDouble();
    broken.postMessage = () => {
      throw new Error('clone failed');
    };
    expect(new SonarComputer(maze, () => broken).trace(maze.start)).toEqual(
      expected
    );
    expect(broken.terminated).toBe(true);
  });
});

describe('pooled visuals', () => {
  it('preallocates, resets and reuses objects; handles exhaustion and duplicate release', () => {
    const pool = new ObjectPool(
      2,
      () => ({ value: 0 }),
      (item) => {
        item.value = 0;
      }
    );
    const first = pool.acquire()!;
    const second = pool.acquire()!;
    first.value = 9;
    expect(pool.acquire()).toBeUndefined();
    expect(pool.exhaustions).toBe(1);
    expect(pool.release(first)).toBe(true);
    expect(first.value).toBe(0);
    expect(pool.release(first)).toBe(false);
    expect(pool.release({ value: 0 })).toBe(false);
    expect(pool.at(0)).toBe(second);
    expect(pool.acquire()).toBe(first);
    pool.clear();
    expect(pool.activeCount).toBe(0);
    expect(() => pool.at(0)).toThrow();
    expect(
      () =>
        new ObjectPool(
          -1,
          () => ({}),
          () => {}
        )
    ).toThrow();
  });
  it('matches reference visibility at arrival, fade and expiry boundaries, with overlapping pulses', () => {
    const maze = createFixedMaze();
    const pulses: Pulse[] = Array.from({ length: 9 }, (_, i) => ({
      number: i + 1,
      origin: maze.start,
      startedAtMs: i * 300,
      result: traceSonar(maze, maze.start, 6),
    }));
    for (const capacity of [0, 1, 10]) {
      const visuals = new SonarVisuals(maze.width, maze.height, capacity);
      for (const reduced of [false, true])
        for (const now of [
          0, 119, 120, 720, 1399, 1400, 1401, 2099, 2100, 2400, 4500, 5220,
        ]) {
          visuals.update(pulses, now, reduced);
          const expected = visibleWalls(pulses, now, reduced);
          expect(
            Array.from(
              visuals.drawOrder.slice(0, visuals.visibleCount),
              (index) => visuals.walls[index]!.id
            )
          ).toEqual([...expected.keys()]);
          for (let i = 0; i < visuals.walls.length; i++)
            expect(visuals.strengths[i]).toBe(
              expected.get(visuals.walls[i]!.id) ?? 0
            );
        }
      visuals.update([], 6000, false);
      expect(visuals.rings.activeCount).toBe(0);
      expect(visuals.reveals.activeCount).toBe(0);
      visuals.clear();
      expect(visuals.fallback).toBe(false);
      visuals.update([pulses[0]!], 0, false);
      expect(visuals.strengths.some((value) => value > 0)).toBe(true);
    }
  });
  it('keeps snapshots and pulse arrays stable between lifecycle boundaries', () => {
    const controller = new GameController(createFixedMaze(), () => 0);
    controller.sendEcho();
    const before = controller.getSnapshot();
    controller.advance(100);
    expect(controller.getSnapshot()).toBe(before);
    controller.advance(720);
    expect(controller.getSnapshot().pulses).toBe(before.pulses);
    controller.advance(2820);
    expect(controller.getSnapshot().pulses).toHaveLength(0);
  });
});
