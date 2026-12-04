import type { ActiveSession, RunSession } from '../game/RunSession';
import type { ReunionSession } from '../game/ReunionSession';
import type { ReunionDiscovery } from '../../shared/reunion/types';
import { familyMemberIds } from '../../shared/reunion/family';
import type { CompactMaze } from '../../shared/maze/compactMaze';
import { gameConfig } from '../../shared/config/gameConfig';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { copy } from '../../shared/copy';
import { toCompactMaze } from '../../shared/maze/compactMaze';
import { createMirrorMaze } from '../../shared/maze/mirrorMaze';
import { CommunityDialog } from '../components/CommunityDialog';
import { CombinedControl } from '../components/CombinedControl';
import { EndRankedAttempt } from '../components/EndRankedAttempt';
import { FamilyFigure, Figure } from '../components/Characters';
import { PartnerFoundCard } from '../components/PartnerFoundCard';
import { GameCanvas } from '../game/GameCanvas';
import { GameController } from '../game/GameController';
import { SonarComputer } from '../game/SonarComputer';
import { movementKey } from '../game/keyboard';
import { reportReady } from '../telemetry/ready';
import { AudioEngine } from '../audio/AudioEngine';
import type { usePreferences } from '../game/usePreferences';

import { RunCountdown } from '../components/RunCountdown';

const noopSubscribe = () => () => {};

export function GameScreen({
  maze,
  extraControl,
  renderExtraControl,
  preferences,
  label,
  wonNote,
  runError,
  retryVerification,
  session,
  reunion,
}: {
  extraControl?: ReactNode;
  renderExtraControl?:
    | ((onOpenChange: (open: boolean) => void) => ReactNode)
    | undefined;
  maze?: CompactMaze;
  preferences: ReturnType<typeof usePreferences>;
  label?: string;
  wonNote?: string;
  runError?: string;
  retryVerification?: () => void;
  session?: RunSession;
  reunion?: {
    session: ReunionSession;
    discoveries: readonly ReunionDiscovery[];
    discoveryBanner?: string | undefined;
    clearBanner?: () => void;
    back: () => void;
  };
}) {
  const activeSession: ActiveSession | undefined = reunion?.session ?? session;
  const [controller] = useState(() => {
    const game = new GameController(
      maze ?? toCompactMaze(createMirrorMaze()),
      () => performance.now(),
      { stopAtExit: !reunion }
    );
    if (activeSession?.actions.length) game.restore(activeSession.actions);
    return game;
  });
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot
  );
  const verification = useSyncExternalStore(
    session ? session.subscribeVerification : noopSubscribe,
    () => session?.getVerification()
  );
  const clearBanner = reunion?.clearBanner;
  const clearReunionBanner = useRef(clearBanner);
  useEffect(() => {
    clearReunionBanner.current = clearBanner;
  }, [clearBanner]);
  useEffect(() => {
    if (!activeSession) return;
    controller.setActionListener(
      (action) => {
        clearReunionBanner.current?.();
        activeSession.record(action);
      },
      (action) =>
        activeSession.awaitingFirstCheckpoint
          ? 'pending'
          : activeSession.canRecord(action)
    );
    if (activeSession.awaitingFirstCheckpoint) void activeSession.flush();
    const hide = () => {
      if (document.hidden) void activeSession.flush(true);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      controller.setActionListener(undefined);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [controller, activeSession]);
  useEffect(() => {
    if (session && snapshot.phase === 'won') void session.submit();
  }, [session, snapshot.phase]);
  const audio = useRef<AudioEngine | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GameCanvas | null>(null);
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
  const isReunion = Boolean(reunion);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const renderer = new GameCanvas(
      element,
      controller.maze,
      preferences.characters,
      { hideExitPartner: isReunion }
    );
    rendererRef.current = renderer;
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
      const walking = renderer.draw(
        state,
        now,
        preferences.reducedMotion,
        controller.getVisualState()
      );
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
    const area = element.parentElement!;
    // The layout reserves the control rows first. Fit the backing canvas to
    // the resulting slot, including after a webview resize or a recovery alert.
    const fitBoard = () => {
      const slot = area.getBoundingClientRect();
      element.style.width = Math.min(slot.width, slot.height) + 'px';
      renderer.resize();
      schedule();
    };
    const observer = new ResizeObserver(fitBoard);
    observer.observe(area);
    fitBoard();
    const unsubscribe = controller.subscribe(schedule);
    const stopMovement = () => controller.clearMovement();
    window.addEventListener('blur', stopMovement);
    window.addEventListener('pagehide', stopMovement);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      stopMovement();
      window.removeEventListener('blur', stopMovement);
      window.removeEventListener('pagehide', stopMovement);
      renderer.dispose();
      rendererRef.current = null;
      observer.disconnect();
      unsubscribe();
      window.clearTimeout(idleTimer);
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [controller, preferences.reducedMotion, preferences.characters, isReunion]);
  const reunionDiscoveries = reunion?.discoveries;
  useEffect(() => {
    if (reunionDiscoveries) {
      rendererRef.current?.setDiscoveredMembers(reunionDiscoveries);
    }
  }, [reunionDiscoveries]);
  useEffect(() => {
    if (snapshot.phase === 'won')
      resultHeading.current?.focus({ preventScroll: true });
  }, [snapshot.phase]);
  const [modalOpen, setModalOpen] = useState(false);
  const handleDialogOpenChange = useCallback(
    (open: boolean) => {
      if (open) controller.clearMovement();
      setModalOpen(open);
    },
    [controller]
  );
  const resolvedExtraControl = renderExtraControl
    ? renderExtraControl(handleDialogOpenChange)
    : extraControl;
  const sendEcho = useCallback((): boolean => {
    if (!controller.sendEcho()) return false;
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
    return true;
  }, [controller]);
  function restart() {
    if (activeSession) {
      void activeSession.abandon();
      return;
    }
    audio.current?.silence();
    controller.reset();
    screen.current?.focus({ preventScroll: true });
  }
  const handleVector = useCallback(
    (source: string | number, vector: { x: number; y: number } | null) =>
      controller.setVectorMovement(source, vector),
    [controller]
  );
  let feedback: string = copy[snapshot.feedback];
  if (reunion?.discoveryBanner) {
    feedback = reunion.discoveryBanner;
  } else if (
    activeSession?.timed &&
    snapshot.feedback === 'ready' &&
    !activeSession.actions.length
  )
    feedback = copy.clockHint;
  else if (session && snapshot.feedback === 'won')
    feedback = copy.partnerReachedNote;
  else if (snapshot.feedback === 'echoSent') {
    if (snapshot.expanding) feedback = copy.slowed;
    else if (snapshot.pulseCount === 1 && !snapshot.pulses.length)
      feedback =
        (controller.maze.rulesVersion ?? 1) >= 2
          ? copy.thirdEchoHint
          : copy.echoHint;
    else if (snapshot.mirrors.length) feedback = copy.mirrorHelp;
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
          <h1>
            {reunion
              ? copy.reunionTitle
              : session
                ? copy.searchTitle
                : copy.titleMain}
          </h1>
          <p>
            {label ?? copy.prototype}
            {controller.maze.difficulty && (
              <> · {copy.difficultyLabels[controller.maze.difficulty]}</>
            )}
          </p>
        </div>
        <div className="game-tools">
          <CommunityDialog
            label={copy.settings}
            buttonClassName="header-tool-btn"
            compactLabel
            icon={
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="3.2"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <path
                  d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
              </svg>
            }
            onOpenChange={handleDialogOpenChange}
          >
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
            </div>
            <div className="game-help">
              <p>{reunion ? copy.reunionExploreHelp : copy.enterHelp}</p>
              <p>
                <span className="keyboard-hint">{copy.echoHelp}</span>
                <span className="touch-hint">{copy.touchControls}</span>
              </p>
              <p>
                {(controller.maze.rulesVersion ?? 1) >= 2
                  ? copy.thirdEchoHint
                  : copy.echoHint}{' '}
                {copy.mirrorHelp}
              </p>
            </div>
          </CommunityDialog>
          {session?.run.mode === 'ranked' && snapshot.phase === 'playing' && (
            <EndRankedAttempt
              compact
              session={session}
              onOpenChange={handleDialogOpenChange}
            />
          )}
          {reunion && (
            <>
              <button onClick={() => void reunion.session.abandon()}>
                {copy.endExploration}
              </button>
              <button onClick={reunion.back}>{copy.returnDaily}</button>
            </>
          )}
          {(!activeSession ||
            (session?.run.mode === 'practice' &&
              snapshot.phase === 'playing')) && (
            <button
              className="header-tool-btn end-tool-btn"
              aria-label={session ? copy.endAttempt : copy.reset}
              onClick={restart}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="tool-label-short">
                {session ? copy.endAttempt : copy.reset}
              </span>
            </button>
          )}
        </div>
      </header>
      <div className="game-hud">
        <div className="legend">
          <span>
            <Figure role="player" appearance={preferences.characters.player} />
            {copy.player}
          </span>
          {reunion ? (
            <span className="reunion-counter">
              <FamilyFigure member="mother" />
              {copy.familyFound(
                reunion.discoveries.length,
                familyMemberIds.length
              )}
            </span>
          ) : (
            <span>
              <Figure
                role="partner"
                appearance={preferences.characters.partner}
              />
              {copy.findPartner}
            </span>
          )}
        </div>
        <div className="game-counters">
          {activeSession?.timed && (
            <RunCountdown
              session={activeSession}
              stopped={snapshot.phase === 'won'}
            />
          )}
          <span className="muted small">
            {copy.echoes} {snapshot.pulseCount}
          </span>
        </div>
      </div>
      <div className="board-area">
        <canvas
          ref={canvas}
          className="board"
          role="img"
          aria-label={
            reunion
              ? copy.reunionBoard
              : copy.board +
                ' ' +
                copy.destination(controller.maze.exit.x, controller.maze.exit.y)
          }
        />
      </div>
      <div className="game-panel">
        {snapshot.phase !== 'won' && (
          <div className="feedback">
            <p
              role="status"
              aria-atomic="true"
              data-feedback={
                reunion?.discoveryBanner ? 'discovery' : snapshot.feedback
              }
            >
              <span key={`${snapshot.attempts}:${snapshot.pulseCount}`}>
                {feedback}
                <span className="sr-only">
                  {' '}
                  {copy.position(snapshot.position.x, snapshot.position.y)}
                </span>
              </span>
            </p>
          </div>
        )}
        {activeSession &&
          runError &&
          snapshot.phase !== 'won' &&
          verification?.state !== 'pending' &&
          runError !== copy.submitFailed && (
          <div className="run-recovery">
            <p role="alert">{runError}</p>
            {runError === copy.clockFailed && (
              <button onClick={() => void activeSession.checkTimeout()}>
                {copy.retry}
              </button>
            )}
            {runError === copy.syncFailed && (
              <button
                onClick={() => {
                  screen.current?.focus({ preventScroll: true });
                  void activeSession.flush(true);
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
            <PartnerFoundCard
              heading={session ? copy.exitReached : copy.won}
              headingLevel="h2"
              headingRef={resultHeading}
              subtitle={`${label ?? copy.prototype}${
                controller.maze.difficulty
                  ? ` · ${copy.difficultyLabels[controller.maze.difficulty]}`
                  : ''
              }`}
              storyLine={!session ? (wonNote ?? copy.wonNote) : undefined}
              characters={preferences.characters}
              reducedMotion={preferences.reducedMotion}
              celebrate={!session || verification?.state === 'verified'}
              stats={[
                { label: copy.statEchoes, value: snapshot.pulseCount },
                {
                  label: copy.statCollisions,
                  value: Math.max(0, snapshot.attempts - snapshot.steps),
                },
                { label: copy.statMoves, value: snapshot.steps },
              ]}
              verification={
                session
                  ? (verification ?? { state: 'submitting' })
                  : undefined
              }
              statusAction={
                session &&
                (verification?.state === 'pending' ||
                  (verification?.state === 'submitting' &&
                    verification.retried)) ? (
                  <button
                    type="button"
                    className="primary"
                    disabled={verification.state === 'submitting'}
                    onClick={retryVerification}
                  >
                    {verification.state === 'submitting'
                      ? copy.verifying
                      : copy.retrySubmit}
                  </button>
                ) : undefined
              }
              actions={
                !session ? (
                  <>
                    <button
                      type="button"
                      className="primary"
                      onClick={restart}
                    >
                      {copy.restart}
                    </button>
                    {resolvedExtraControl}
                  </>
                ) : undefined
              }
            />
          </section>
        ) : (
          <div className="control-dock">
            <div className="dock-left">
              <button
                type="button"
                className="dock-mute-button"
                aria-pressed={preferences.muted}
                aria-label={preferences.muted ? copy.unmute : copy.mute}
                title={preferences.muted ? copy.unmute : copy.mute}
                onClick={() => {
                  audio.current?.setMuted(!preferences.muted);
                  preferences.toggleMuted();
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 9.5h4l5-4v13l-5-4H4z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                  />
                  {preferences.muted ? (
                    <path
                      d="m16.5 9.5 4 5m0-5-4 5"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  ) : (
                    <>
                      <path
                        d="M16.5 9a4.2 4.2 0 0 1 0 6"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                      <path
                        d="M19.2 6.8a7.4 7.4 0 0 1 0 10.4"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                    </>
                  )}
                </svg>
              </button>
            </div>
            <CombinedControl
              onVectorChange={handleVector}
              onEcho={sendEcho}
              slowed={snapshot.expanding}
              disabled={modalOpen}
              reducedMotion={preferences.reducedMotion}
            />
            {resolvedExtraControl ? (
              <div className="community-echo-slot">
                {resolvedExtraControl}
              </div>
            ) : (
              <div className="community-echo-slot empty" aria-hidden="true" />
            )}
          </div>
        )}
      </div>
    </main>
  );
}
