export const TAP_SLOP_MIN_PX = 8;
export const TAP_SLOP_RATIO = 0.08;
export const TAP_SLOP_PX = Math.max(TAP_SLOP_MIN_PX, 0.08 * 152);
export const TAP_MAX_MS = 350;
export const DRAG_DEADZONE = 0.18;
export const MAX_TRAVEL = 0.4;

export function tapSlopForDiameter(ringDiameter: number): number {
  return Math.max(TAP_SLOP_MIN_PX, TAP_SLOP_RATIO * ringDiameter);
}

export type GesturePhase = 'idle' | 'pressed' | 'dragging';
export type GestureOutcome = 'none' | 'echo' | 'ignored';
export type Vector2 = Readonly<{ x: number; y: number }>;

export type GestureSnapshot = Readonly<{
  phase: GesturePhase;
  pointerId: number | null;
  downX: number;
  downY: number;
  downAtMs: number;
  thumbX: number;
  thumbY: number;
  direction: Vector2;
  latched: boolean;
  active: boolean;
  outcome: GestureOutcome;
}>;

export type GestureConfig = {
  now?: () => number;
  ringDiameter?: number;
  tapSlopPx?: number;
  tapMaxMs?: number;
  dragDeadzone?: number;
  maxTravel?: number;
};

const ZERO: Vector2 = { x: 0, y: 0 };

function idleSnapshot(outcome: GestureOutcome = 'none'): GestureSnapshot {
  return {
    phase: 'idle',
    pointerId: null,
    downX: 0,
    downY: 0,
    downAtMs: 0,
    thumbX: 0,
    thumbY: 0,
    direction: ZERO,
    latched: false,
    active: false,
    outcome,
  };
}

/**
 * Pure gesture state machine for the combined sonar + movement control:
 * `idle -> pressed -> (tap | dragging) -> idle`.
 * Measures displacement from pointer-down origin and latches drag mode once
 * displacement exceeds TAP_SLOP_PX so releases after any drag never echo.
 */
export function createGestureClassifier(config: GestureConfig = {}) {
  const clock = config.now ?? (() => Date.now());
  let ringDiameter = config.ringDiameter ?? 152;
  const tapMaxMs = config.tapMaxMs ?? TAP_MAX_MS;
  const dragDeadzone = config.dragDeadzone ?? DRAG_DEADZONE;
  const maxTravel = config.maxTravel ?? MAX_TRAVEL;
  let explicitSlop = config.tapSlopPx;

  let state: GestureSnapshot = idleSnapshot();

  const maxTravelPx = () => Math.max(1, (ringDiameter / 2) * maxTravel);
  const slopPx = () => explicitSlop ?? tapSlopForDiameter(ringDiameter);

  return {
    getState(): GestureSnapshot {
      return state;
    },

    setRingDiameter(diameter: number): void {
      if (Number.isFinite(diameter) && diameter > 0) {
        ringDiameter = diameter;
      }
    },

    setTapSlopPx(px: number): void {
      if (Number.isFinite(px) && px >= 0) explicitSlop = px;
    },

    onPointerDown(
      pointerId: number,
      clientX: number,
      clientY: number
    ): GestureSnapshot {
      if (state.phase !== 'idle' || state.pointerId !== null) {
        return state;
      }
      state = {
        phase: 'pressed',
        pointerId,
        downX: clientX,
        downY: clientY,
        downAtMs: clock(),
        thumbX: 0,
        thumbY: 0,
        direction: ZERO,
        latched: false,
        active: false,
        outcome: 'none',
      };
      return state;
    },

    onPointerMove(
      pointerId: number,
      clientX: number,
      clientY: number
    ): GestureSnapshot {
      if (state.phase === 'idle' || state.pointerId !== pointerId) {
        return state;
      }
      if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
        return state;
      }
      const dx = clientX - state.downX;
      const dy = clientY - state.downY;
      const distance = Math.hypot(dx, dy);
      const travel = maxTravelPx();
      const scale = distance > travel && distance > 0 ? travel / distance : 1;
      const thumbX = dx * scale;
      const thumbY = dy * scale;

      const latched = state.latched || distance > slopPx();
      if (!latched) {
        state = {
          ...state,
          thumbX,
          thumbY,
          direction: ZERO,
          latched: false,
          active: false,
          outcome: 'none',
        };
        return state;
      }

      const deadzonePx = travel * dragDeadzone;
      if (distance > deadzonePx && distance > 0) {
        state = {
          ...state,
          phase: 'dragging',
          thumbX,
          thumbY,
          direction: { x: dx / distance, y: dy / distance },
          latched: true,
          active: true,
          outcome: 'none',
        };
      } else {
        state = {
          ...state,
          phase: 'dragging',
          thumbX,
          thumbY,
          direction: ZERO,
          latched: true,
          active: false,
          outcome: 'none',
        };
      }
      return state;
    },

    onPointerUp(pointerId: number): GestureSnapshot {
      if (state.phase === 'idle' || state.pointerId !== pointerId) {
        return state;
      }
      let outcome: GestureOutcome = 'none';
      if (!state.latched) {
        const elapsed = clock() - state.downAtMs;
        outcome = elapsed <= tapMaxMs ? 'echo' : 'ignored';
      }
      state = idleSnapshot(outcome);
      return state;
    },

    isTapExpired(): boolean {
      return (
        state.phase === 'pressed' &&
        !state.latched &&
        clock() - state.downAtMs > tapMaxMs
      );
    },

    cancel(pointerId?: number): GestureSnapshot {
      if (
        state.phase === 'idle' ||
        (pointerId !== undefined && state.pointerId !== pointerId)
      ) {
        return state;
      }
      state = idleSnapshot('none');
      return state;
    },
  };
}
