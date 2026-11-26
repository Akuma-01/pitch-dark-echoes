import type { RunSession } from '../game/RunSession';
import type { CompactMaze } from '../../shared/maze/compactMaze';
import { gameConfig } from '../../shared/config/gameConfig';
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { copy } from '../../shared/copy';
import { toCompactMaze } from '../../shared/maze/compactMaze';
import { createMirrorMaze } from '../../shared/maze/mirrorMaze';
import { EndRankedAttempt } from '../components/EndRankedAttempt';
import { Figure, Reunion } from '../components/Characters';
import { MovementPad } from '../components/MovementPad';
import { GameCanvas } from '../game/GameCanvas';
import { GameController } from '../game/GameController';
import { SonarComputer } from '../game/SonarComputer';
import { movementKey } from '../game/keyboard';
import { reportReady } from '../telemetry/ready';
import { AudioEngine } from '../audio/AudioEngine';
import type { usePreferences } from '../game/usePreferences';

export function GameScreen({
  maze,
  extraControl,
  preferences,
  label,
  wonNote,
  runError,
  retryVerification,
  session,
}: {
  extraControl?: ReactNode;
  maze?: CompactMaze;
  preferences: ReturnType<typeof usePreferences>;
  label?: string;
  wonNote?: string;
  runError?: string;
  retryVerification?: () => void;
  session?: RunSession;
}) {
  const [controller] = useState(() => {
    const game = new GameController(
      maze ?? toCompactMaze(createMirrorMaze()),
      () => performance.now()
    );
    if (session?.actions.length) game.restore(session.actions);
    return game;
  });
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot
  );
  useEffect(() => {
    if (!session) return;
    controller.setActionListener(session.record, session.canRecord);
    const hide = () => {
      if (document.hidden) void session.flush(true);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      controller.setActionListener(undefined);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [controller, session]);
  useEffect(() => {
    if (session && snapshot.phase === 'won') void session.submit();
  }, [session, snapshot.phase]);
  const audio = useRef<AudioEngine | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const engine = new AudioEngine();
    audio.current = engine;
    const hide = () => {
      if (document.hidden) engine.silence();
    };
    document.addEventListener('visibilitychange', hide);
    screen.current?.focus({ preventScroll: true });
    reportReady();
    return () => {
      document.removeEventListener('visibilitychange', hide);
      engine.dispose();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    const computer = new SonarComputer(controller.maze);
    controller.setSonarComputer(computer);
    return () => {
      controller.setSonarComputer(undefined);
      computer.dispose();
    };
  }, [controller]);
  useEffect(() => {
    audio.current?.setMuted(preferences.muted);
  }, [preferences.muted]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const renderer = new GameCanvas(
      element,
      controller.maze,
      preferences.characters
    );
    let frame = 0;
    let idleTimer: number | undefined;
    const schedule = () => {
      window.clearTimeout(idleTimer);
      if (!frame && !document.hidden) frame = requestAnimationFrame(render);
    };
    const render = () => {
      frame = 0;
      const now = performance.now();
      controller.advance(now);
      const state = controller.getSnapshot();
      const walking = renderer.draw(state, now, preferences.reducedMotion);
      if (
        walking ||
        controller.walkingInputActive ||
        state.pulses.length ||
        state.expanding
      )
        schedule();
      else if (!preferences.reducedMotion && !document.hidden && !frame)
        idleTimer = window.setTimeout(schedule, 160);
    };
    const visibility = () => {
      if (document.hidden) {
        controller.clearMovement();
        window.clearTimeout(idleTimer);
        cancelAnimationFrame(frame);
        frame = 0;
      } else schedule();
    };
    const observer = new ResizeObserver(() => {
      renderer.resize();
      schedule();
    });
    observer.observe(element);
    const unsubscribe = controller.subscribe(schedule);
    const stopMovement = () => controller.clearMovement();
    window.addEventListener('blur', stopMovement);
    window.addEventListener('pagehide', stopMovement);
    document.addEventListener('visibilitychange', visibility);
    render();
    return () => {
      stopMovement();
      window.removeEventListener('blur', stopMovement);
      window.removeEventListener('pagehide', stopMovement);
      renderer.dispose();
      observer.disconnect();
      unsubscribe();
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [controller, preferences.reducedMotion, preferences.characters]);
  useEffect(() => {
    if (snapshot.phase === 'won')
      resultHeading.current?.focus({ preventScroll: true });
  }, [snapshot.phase]);
  function sendEcho() {
    if (controller.sendEcho()) {
      const segments = controller.getSnapshot().pulses.at(-1)!.result
        .reflectedSegments;
      const first = segments.reduce(
        (step, segment) =>
          segment.turn ? Math.min(step, segment.distanceUnits) : step,
        Infinity
      );
      void audio.current?.ping(
        Number.isFinite(first) ? first * gameConfig.sonarStepMs : undefined
      );
    }
  }
  function restart() {
    if (session) {
      void session.abandon();
      return;
    }
    audio.current?.silence();
    controller.reset();
    screen.current?.focus({ preventScroll: true });
  }
  return (
    <main
      ref={screen}
      tabIndex={-1}
      className="screen game"
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (
          !(next instanceof HTMLElement) ||
          !event.currentTarget.contains(next) ||
          next.closest('dialog')
        )
          controller.clearMovement();
      }}
      onKeyUp={(event) =>
        controller.releaseMovement(event.code || event.key.toLowerCase())
      }
      onKeyDown={(event) => {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('dialog')) return;
        const editing =
          target instanceof HTMLElement &&
          Boolean(
            target.closest('input, textarea, select, [contenteditable="true"]')
          );
        if (
          !editing &&
          event.key === ' ' &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !(target instanceof HTMLElement && target.closest('button'))
        ) {
          event.preventDefault();
          if (!event.repeat) sendEcho();
          return;
        }
        const direction = movementKey(event.nativeEvent, editing);
        if (direction) {
          event.preventDefault();
          controller.holdMovement(
            event.code || event.key.toLowerCase(),
            direction
          );
        }
        // Native repeat must not scroll the viewport while the maze owns input.
        else if (
          event.repeat &&
          !editing &&
          ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
            event.key
          )
        )
          event.preventDefault();
      }}
    >
      <header className="game-header">
        <div>
          <h1>{copy.title}</h1>
          <p>{label ?? copy.prototype}</p>
        </div>
        {session?.run.mode === 'ranked' && snapshot.phase === 'playing' && (
          <EndRankedAttempt session={session} />
        )}
        {(!session ||
          (session.run.mode === 'practice' &&
            snapshot.phase === 'playing')) && (
          <button onClick={restart}>
            {session ? copy.endAttempt : copy.reset}
          </button>
        )}
      </header>
      <div className="game-content">
        <div className="board-area">
          <div className="legend">
            <span>
              <Figure
                role="player"
                appearance={preferences.characters.player}
              />
              {copy.player}
            </span>
            <span>
              <Figure
                role="partner"
                appearance={preferences.characters.partner}
              />
              {copy.exit}
            </span>
          </div>
          <canvas
            ref={canvas}
            className="board"
            role="img"
            aria-label={
              copy.board +
              ' ' +
              copy.destination(controller.maze.exit.x, controller.maze.exit.y)
            }
          />
        </div>
        <div className="game-panel">
          <div className="feedback">
            <p
              role="status"
              aria-atomic="true"
              data-feedback={snapshot.feedback}
            >
              <span key={`${snapshot.attempts}:${snapshot.pulseCount}`}>
                {copy[snapshot.feedback]}
                <span className="sr-only">
                  {' '}
                  {copy.position(snapshot.position.x, snapshot.position.y)}
                </span>
              </span>
            </p>
            <span className="muted small">
              {copy.echoes} {snapshot.pulseCount}
            </span>
          </div>
          {session && runError && runError !== copy.submitFailed && (
            <div className="run-recovery">
              <p role="alert">{runError}</p>
              {runError === copy.syncFailed && (
                <button
                  onClick={() => {
                    screen.current?.focus({ preventScroll: true });
                    void session.flush(true);
                  }}
                >
                  {copy.retrySave}
                </button>
              )}
              {runError === copy.runConflict && (
                <button onClick={() => window.location.reload()}>
                  {copy.reloadRun}
                </button>
              )}
              {runError === copy.runRequestFailed && (
                <button onClick={restart}>{copy.retry}</button>
              )}
            </div>
          )}
          {snapshot.phase === 'won' ? (
            <section className="result">
              <h2 ref={resultHeading} tabIndex={-1}>
                {copy.won}
                {!session && (
                  <Reunion
                    characters={preferences.characters}
                    animate={!preferences.reducedMotion}
                  />
                )}
              </h2>
              {session ? (
                runError === copy.submitFailed ? (
                  <>
                    <p role="alert">{copy.submitFailed}</p>
                    <button className="primary" onClick={retryVerification}>
                      {copy.retrySubmit}
                    </button>
                  </>
                ) : (
                  <p role="status">{copy.verifying}</p>
                )
              ) : (
                <>
                  <p>{wonNote ?? copy.wonNote}</p>
                  <button className="primary" onClick={restart}>
                    {copy.restart}
                  </button>
                </>
              )}
            </section>
          ) : (
            <div className="control-row">
              <div className="sonar-controls">
                <button className="primary echo-button" onClick={sendEcho}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" fill="currentColor" />
                    <path
                      d="M12 3a9 9 0 0 1 9 9M12 21a9 9 0 0 1-9-9"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  </svg>
                  {copy.sendEcho}
                </button>
                <p className="small muted">
                  {snapshot.expanding ? (
                    copy.slowed
                  ) : snapshot.pulseCount === 1 && !snapshot.pulses.length ? (
                    controller.maze.rulesVersion === 2 ? (
                      copy.thirdEchoHint
                    ) : (
                      copy.echoHint
                    )
                  ) : snapshot.mirrors.length ? (
                    copy.mirrorHelp
                  ) : (
                    <>
                      <span className="keyboard-hint">{copy.echoHelp}</span>
                      <span className="touch-hint">{copy.touchControls}</span>
                    </>
                  )}
                </p>
              </div>
              <MovementPad
                onHold={(source, direction) =>
                  controller.holdMovement(source, direction)
                }
                onRelease={(source) => controller.releaseMovement(source)}
                onMove={(direction) => controller.move(direction)}
              />
            </div>
          )}
          <div className="preferences">
            <button
              aria-pressed={preferences.muted}
              onClick={() => {
                audio.current?.setMuted(!preferences.muted);
                preferences.toggleMuted();
              }}
            >
              {copy.mute}
            </button>
            <button
              aria-pressed={preferences.reducedMotion}
              onClick={preferences.toggleMotion}
            >
              {copy.reduceMotion}
            </button>
            {extraControl}
          </div>
        </div>
      </div>
    </main>
  );
}
