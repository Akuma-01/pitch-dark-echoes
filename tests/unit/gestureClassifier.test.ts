import { describe, expect, it } from 'vitest';
import {
  DRAG_DEADZONE,
  MAX_TRAVEL,
  TAP_MAX_MS,
  createGestureClassifier,
  tapSlopForDiameter,
} from '../../src/client/game/gesture';

describe('gesture classifier for combined sonar and movement control', () => {
  it('triggers echo on quick tap inside slop and absorbs small jitter', () => {
    let now = 100;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 150,
    });
    const slop = tapSlopForDiameter(150);

    expect(classifier.onPointerDown(1, 100, 100).phase).toBe('pressed');
    now += 40;
    const jitter = classifier.onPointerMove(1, 104, 103);
    expect(jitter.latched).toBe(false);
    expect(jitter.active).toBe(false);
    expect(jitter.phase).toBe('pressed');
    expect(Math.hypot(104 - 100, 103 - 100)).toBeLessThanOrEqual(slop);

    now += 40;
    const released = classifier.onPointerUp(1);
    expect(released.outcome).toBe('echo');
    expect(released.phase).toBe('idle');
    expect(released.active).toBe(false);
  });

  it('latches drag mode when displacement exceeds slop and never echoes on release', () => {
    let now = 0;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 152,
    });

    classifier.onPointerDown(1, 50, 50);
    now = 30;
    const drag = classifier.onPointerMove(1, 90, 50);
    expect(drag.phase).toBe('dragging');
    expect(drag.latched).toBe(true);
    expect(drag.active).toBe(true);
    expect(drag.direction.x).toBeCloseTo(1, 6);
    expect(drag.direction.y).toBeCloseTo(0, 6);

    now = 60;
    const up = classifier.onPointerUp(1);
    expect(up.outcome).toBe('none');
    expect(up.phase).toBe('idle');
  });

  it('treats a fast flick beyond slop within 150ms as drag without triggering echo', () => {
    let now = 0;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 152,
    });

    classifier.onPointerDown(1, 50, 50);
    now = 45;
    const flick = classifier.onPointerMove(1, 70, 50);
    expect(flick.phase).toBe('dragging');
    expect(flick.latched).toBe(true);

    now = 90;
    const up = classifier.onPointerUp(1);
    expect(up.outcome).toBe('none');
  });

  it('keeps drag latched if pointer returns to origin so release never triggers echo', () => {
    let now = 0;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 152,
    });

    classifier.onPointerDown(1, 80, 80);
    now = 50;
    const draggedOut = classifier.onPointerMove(1, 130, 80);
    expect(draggedOut.latched).toBe(true);
    expect(draggedOut.active).toBe(true);

    now = 120;
    const backInside = classifier.onPointerMove(1, 80, 80);
    expect(backInside.phase).toBe('dragging');
    expect(backInside.latched).toBe(true);
    expect(backInside.active).toBe(false);
    expect(backInside.direction).toEqual({ x: 0, y: 0 });

    now = 160;
    const up = classifier.onPointerUp(1);
    expect(up.outcome).toBe('none');
  });

  it('ignores long presses held past TAP_MAX_MS without dragging', () => {
    let now = 1000;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 152,
    });

    classifier.onPointerDown(1, 100, 100);
    now += TAP_MAX_MS - 20;
    expect(classifier.isTapExpired()).toBe(false);

    now += 40;
    expect(classifier.isTapExpired()).toBe(true);
    const up = classifier.onPointerUp(1);
    expect(up.outcome).toBe('ignored');
    expect(up.phase).toBe('idle');
  });

  it('cancels cleanly on cancel or blur without firing echo and ignores second pointer', () => {
    let now = 0;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: 152,
    });

    classifier.onPointerDown(1, 100, 100);
    // Second pointer while pointer 1 is held is ignored.
    const second = classifier.onPointerDown(2, 110, 110);
    expect(second.pointerId).toBe(1);
    const secondMove = classifier.onPointerMove(2, 160, 100);
    expect(secondMove.pointerId).toBe(1);
    expect(secondMove.phase).toBe('pressed');

    now = 40;
    const cancelled = classifier.cancel();
    expect(cancelled.phase).toBe('idle');
    expect(cancelled.outcome).toBe('none');
    expect(cancelled.pointerId).toBeNull();
    // Late pointerup for pointer 1 after cancel is a no-op.
    expect(classifier.onPointerUp(1).outcome).toBe('none');
  });

  it('normalizes diagonal direction vectors to unit length and clamps thumb travel', () => {
    let now = 0;
    const diameter = 150;
    const maxTravel = (diameter / 2) * MAX_TRAVEL;
    const classifier = createGestureClassifier({
      now: () => now,
      ringDiameter: diameter,
    });

    classifier.onPointerDown(1, 100, 100);
    now = 50;
    // Far diagonal push at 45 degrees.
    const diag = classifier.onPointerMove(1, 200, 200);
    expect(diag.active).toBe(true);
    expect(Math.hypot(diag.direction.x, diag.direction.y)).toBeCloseTo(1, 6);
    expect(diag.direction.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(diag.direction.y).toBeCloseTo(Math.SQRT1_2, 6);
    expect(Math.hypot(diag.thumbX, diag.thumbY)).toBeCloseTo(maxTravel, 5);

    // Move inside deadzone after latch: active false until exiting deadzone.
    const insideDeadzoneDist = maxTravel * DRAG_DEADZONE * 0.5;
    const inside = classifier.onPointerMove(1, 100 + insideDeadzoneDist, 100);
    expect(inside.latched).toBe(true);
    expect(inside.active).toBe(false);
    expect(inside.direction).toEqual({ x: 0, y: 0 });
  });
});
