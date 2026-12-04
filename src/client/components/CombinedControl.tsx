import { useCallback, useEffect, useRef, useState } from 'react';
import { copy } from '../../shared/copy';
import {
  createGestureClassifier,
  TAP_MAX_MS,
  type GesturePhase,
  type Vector2,
} from '../game/gesture';

type ChevronMask = { n: boolean; e: boolean; s: boolean; w: boolean };
const EMPTY_MASK: ChevronMask = { n: false, e: false, s: false, w: false };
const HINT_STORAGE_KEY = 'pitch-dark:combined-hint-dismissed';
const HINT_DURATION_MS = 4500;

function readHintDismissed(): boolean {
  try {
    return localStorage.getItem(HINT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistHintDismissed(): void {
  try {
    localStorage.setItem(HINT_STORAGE_KEY, 'true');
  } catch {
    /* Session-only dismissal when localStorage is unavailable. */
  }
}

function maskForDirection(dir: Vector2, active: boolean): ChevronMask {
  if (!active) return EMPTY_MASK;
  return {
    n: dir.y <= -0.35,
    e: dir.x >= 0.35,
    s: dir.y >= 0.35,
    w: dir.x <= -0.35,
  };
}

function sameMask(a: ChevronMask, b: ChevronMask): boolean {
  return a.n === b.n && a.e === b.e && a.s === b.s && a.w === b.w;
}

export function CombinedControl({
  onVectorChange,
  onEcho,
  slowed = false,
  disabled = false,
  reducedMotion = false,
}: {
  onVectorChange: (source: string | number, vector: Vector2 | null) => void;
  onEcho: () => boolean;
  slowed?: boolean;
  disabled?: boolean;
  reducedMotion?: boolean;
}) {
  const ringRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const classifierRef = useRef(createGestureClassifier());
  const tapTimerRef = useRef<number | undefined>(undefined);
  const outcomeTimerRef = useRef<number | undefined>(undefined);
  const onVectorRef = useRef(onVectorChange);
  const onEchoRef = useRef(onEcho);
  const reducedMotionRef = useRef(Boolean(reducedMotion));
  const sawEchoRef = useRef(false);
  const sawMoveRef = useRef(false);
  const lastActiveRef = useRef(false);
  const chevronsRef = useRef<ChevronMask>(EMPTY_MASK);

  const [phase, setPhase] = useState<GesturePhase>('idle');
  const [chevrons, setChevrons] = useState<ChevronMask>(EMPTY_MASK);
  const [outcomeCue, setOutcomeCue] = useState<'none' | 'echo' | 'ignored'>(
    'none'
  );
  const [rippleKey, setRippleKey] = useState(0);
  const [hintVisible, setHintVisible] = useState(() => !readHintDismissed());

  useEffect(() => {
    onVectorRef.current = onVectorChange;
    onEchoRef.current = onEcho;
    reducedMotionRef.current = Boolean(reducedMotion);
  }, [onVectorChange, onEcho, reducedMotion]);

  const dismissHint = useCallback(() => {
    setHintVisible(false);
    persistHintDismissed();
  }, []);

  useEffect(() => {
    if (!hintVisible) return;
    const timer = window.setTimeout(dismissHint, HINT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [hintVisible, dismissHint]);

  const noteInteraction = useCallback(
    (kind: 'echo' | 'move') => {
      if (kind === 'echo') sawEchoRef.current = true;
      else sawMoveRef.current = true;
      if (sawEchoRef.current && sawMoveRef.current) dismissHint();
    },
    [dismissHint]
  );

  const resetThumbVisual = useCallback(() => {
    ringRef.current?.classList.remove('dragging');
    if (thumbRef.current) {
      if (!reducedMotionRef.current) void thumbRef.current.offsetWidth;
      thumbRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
  }, []);

  const flashOutcome = useCallback((kind: 'echo' | 'ignored') => {
    window.clearTimeout(outcomeTimerRef.current);
    setOutcomeCue(kind);
    if (kind === 'echo') setRippleKey((k) => k + 1);
    outcomeTimerRef.current = window.setTimeout(
      () => setOutcomeCue('none'),
      kind === 'echo' ? 420 : 280
    );
  }, []);

  const clearTimers = useCallback(() => {
    window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = undefined;
  }, []);

  const cancelControl = useCallback(
    (pointerId?: number) => {
      const before = classifierRef.current.getState();
      if (
        before.phase === 'idle' ||
        (pointerId !== undefined && before.pointerId !== pointerId)
      ) {
        return;
      }
      classifierRef.current.cancel(pointerId);
      clearTimers();
      setPhase('idle');
      if (!sameMask(chevronsRef.current, EMPTY_MASK)) {
        chevronsRef.current = EMPTY_MASK;
        setChevrons(EMPTY_MASK);
      }
      resetThumbVisual();
      if (lastActiveRef.current) {
        lastActiveRef.current = false;
        onVectorRef.current('combined', null);
      }
    },
    [clearTimers, resetThumbVisual]
  );

  useEffect(() => {
    if (disabled) cancelControl();
  }, [disabled, cancelControl]);

  const applyMove = useCallback(
    (pointerId: number, clientX: number, clientY: number) => {
      const prevPhase = classifierRef.current.getState().phase;
      const next = classifierRef.current.onPointerMove(
        pointerId,
        clientX,
        clientY
      );
      if (next.phase !== prevPhase) {
        clearTimers();
        setPhase(next.phase);
      }
      if (thumbRef.current) {
        thumbRef.current.style.transform = `translate3d(${next.thumbX}px, ${next.thumbY}px, 0)`;
      }
      const nextMask = maskForDirection(next.direction, next.active);
      if (!sameMask(chevronsRef.current, nextMask)) {
        chevronsRef.current = nextMask;
        setChevrons(nextMask);
      }
      if (next.active) {
        lastActiveRef.current = true;
        onVectorRef.current('combined', next.direction);
        noteInteraction('move');
      } else if (lastActiveRef.current) {
        lastActiveRef.current = false;
        onVectorRef.current('combined', null);
      }
    },
    [clearTimers, noteInteraction]
  );

  const finishPointer = useCallback(
    (pointerId: number) => {
      const prev = classifierRef.current.getState();
      if (prev.phase === 'idle' || prev.pointerId !== pointerId) return;
      const next = classifierRef.current.onPointerUp(pointerId);
      clearTimers();
      setPhase('idle');
      if (!sameMask(chevronsRef.current, EMPTY_MASK)) {
        chevronsRef.current = EMPTY_MASK;
        setChevrons(EMPTY_MASK);
      }
      resetThumbVisual();
      if (lastActiveRef.current) {
        lastActiveRef.current = false;
        onVectorRef.current('combined', null);
      }
      if (next.outcome === 'echo') {
        onEchoRef.current();
        flashOutcome('echo');
        noteInteraction('echo');
      } else if (next.outcome === 'ignored') {
        flashOutcome('ignored');
      }
    },
    [clearTimers, flashOutcome, noteInteraction, resetThumbVisual]
  );

  useEffect(() => {
    const cancel = () => cancelControl();
    const onVis = () => {
      if (document.hidden) cancelControl();
    };
    const onWindowMove = (event: PointerEvent) => {
      const current = classifierRef.current.getState();
      if (current.pointerId !== event.pointerId) return;
      if (ringRef.current?.hasPointerCapture?.(event.pointerId)) return;
      applyMove(event.pointerId, event.clientX, event.clientY);
    };
    const onWindowUp = (event: PointerEvent) => {
      finishPointer(event.pointerId);
    };
    const onWindowCancel = (event: PointerEvent) => {
      cancelControl(event.pointerId);
    };
    window.addEventListener('blur', cancel);
    window.addEventListener('pagehide', cancel);
    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowCancel);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pagehide', cancel);
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowCancel);
      document.removeEventListener('visibilitychange', onVis);
      window.clearTimeout(outcomeTimerRef.current);
      cancelControl();
    };
  }, [applyMove, cancelControl, finishPointer]);

  return (
    <div className="combined-control-wrap">
      {hintVisible && (
        <p className="combined-hint" aria-hidden="true">
          <span>{copy.controlHintTap}</span>
          <span>{copy.controlHintDrag}</span>
        </p>
      )}
      <div
        ref={ringRef}
        role="application"
        tabIndex={disabled ? -1 : 0}
        aria-label={copy.controlAriaLabel}
        aria-disabled={disabled || undefined}
        className={`combined-ring${phase === 'dragging' ? ' dragging' : ''}${phase === 'pressed' ? ' pressed' : ''}${slowed ? ' slowed' : ''}`}
        data-phase={phase}
        data-slowed={slowed ? 'true' : undefined}
        data-outcome={outcomeCue !== 'none' ? outcomeCue : undefined}
        onPointerDown={(event) => {
          if (disabled) return;
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          if (classifierRef.current.getState().phase !== 'idle') return;
          const rect = ringRef.current?.getBoundingClientRect();
          if (rect?.width) classifierRef.current.setRingDiameter(rect.width);
          const next = classifierRef.current.onPointerDown(
            event.pointerId,
            event.clientX,
            event.clientY
          );
          if (next.phase !== 'pressed') return;
          setPhase('pressed');
          clearTimers();
          tapTimerRef.current = window.setTimeout(() => {
            if (classifierRef.current.isTapExpired()) {
              flashOutcome('ignored');
            }
          }, TAP_MAX_MS + 10);
          try {
            event.currentTarget.setPointerCapture?.(event.pointerId);
          } catch {
            /* Window pointer listeners handle uncaptured drags. */
          }
        }}
        onPointerMove={(event) => {
          if (classifierRef.current.getState().pointerId !== event.pointerId)
            return;
          applyMove(event.pointerId, event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          try {
            if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
              event.currentTarget.releasePointerCapture?.(event.pointerId);
            }
          } catch {
            /* Ignore capture release errors on detached pointers. */
          }
          finishPointer(event.pointerId);
        }}
        onPointerCancel={(event) => cancelControl(event.pointerId)}
        onLostPointerCapture={(event) => cancelControl(event.pointerId)}
        onContextMenu={(event) => {
          event.preventDefault();
          cancelControl();
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) {
              onEchoRef.current();
              flashOutcome('echo');
              noteInteraction('echo');
            }
          }
        }}
      >
        <svg
          className="combined-grooves"
          viewBox="0 0 100 100"
          aria-hidden="true"
        >
          <circle cx="50" cy="50" r="41" />
          <circle cx="50" cy="50" r="32" />
          <circle cx="50" cy="50" r="23" />
          <line x1="20" y1="20" x2="23.5" y2="23.5" className="diag-tick" />
          <line x1="80" y1="20" x2="76.5" y2="23.5" className="diag-tick" />
          <line x1="80" y1="80" x2="76.5" y2="76.5" className="diag-tick" />
          <line x1="20" y1="80" x2="23.5" y2="76.5" className="diag-tick" />
        </svg>

        <span
          aria-hidden="true"
          className={`combined-chevron north${chevrons.n ? ' active' : ''}`}
        />
        <span
          aria-hidden="true"
          className={`combined-chevron east${chevrons.e ? ' active' : ''}`}
        />
        <span
          aria-hidden="true"
          className={`combined-chevron south${chevrons.s ? ' active' : ''}`}
        />
        <span
          aria-hidden="true"
          className={`combined-chevron west${chevrons.w ? ' active' : ''}`}
        />

        {rippleKey > 0 && !reducedMotion && (
          <span
            key={rippleKey}
            aria-hidden="true"
            className="combined-ripple"
          />
        )}

        <span ref={thumbRef} aria-hidden="true" className="combined-thumb">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="combined-sonar-icon"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="2.2" fill="currentColor" />
            <path
              d="M8.5 8.5a5 5 0 0 1 7 0M15.5 15.5a5 5 0 0 1-7 0"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <path
              d="M5.5 5.5a9.2 9.2 0 0 1 13 0M18.5 18.5a9.2 9.2 0 0 1-13 0"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </div>
    </div>
  );
}
