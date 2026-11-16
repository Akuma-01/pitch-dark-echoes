import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { copy } from '../../shared/copy';
import { createFixedMaze } from '../../shared/maze/fixedMaze';
import { MovementPad } from '../components/MovementPad';
import { drawMaze } from '../game/GameCanvas';
import { GameController } from '../game/GameController';
import { movementKey } from '../game/keyboard';
import { reportReady } from '../telemetry/ready';

export function GameScreen() {
  const [controller] = useState(
    () => new GameController(createFixedMaze(), () => performance.now())
  );
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const render = () =>
      drawMaze(element, controller.maze, controller.getSnapshot());
    const observer = new ResizeObserver(render);
    observer.observe(element);
    const unsubscribe = controller.subscribe(render);
    render();
    screen.current?.focus({ preventScroll: true });
    reportReady();
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [controller]);
  useEffect(() => {
    if (snapshot.phase === 'won')
      resultHeading.current?.focus({ preventScroll: true });
  }, [snapshot.phase]);
  function restart() {
    controller.reset();
    screen.current?.focus({ preventScroll: true });
  }
  return (
    <main
      ref={screen}
      tabIndex={-1}
      className="screen game"
      onKeyDown={(event) => {
        const target = event.target;
        const editing =
          target instanceof HTMLElement &&
          Boolean(
            target.closest('input, textarea, select, [contenteditable="true"]')
          );
        const direction = movementKey(event.nativeEvent, editing);
        if (direction) {
          event.preventDefault();
          controller.move(direction);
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
          <p>{copy.prototype}</p>
        </div>
        <button onClick={restart}>{copy.reset}</button>
      </header>
      <div className="game-content">
        <div className="board-area">
          <div className="legend">
            <span>
              <svg
                className="player-icon"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path d="m8 2 6 6-6 6-6-6Z" fill="currentColor" />
              </svg>
              {copy.player}
            </span>
            <span>
              <svg
                className="exit-icon"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path d="M3 14V2h10v12" stroke="currentColor" strokeWidth="2" />
              </svg>
              {copy.exit}
            </span>
          </div>
          <canvas
            ref={canvas}
            className="board"
            role="img"
            aria-label={copy.board}
          />
        </div>
        <div className="game-panel">
          <div className="feedback">
            <p
              role="status"
              aria-atomic="true"
              data-feedback={snapshot.feedback}
            >
              <span key={snapshot.attempts}>
                {copy[snapshot.feedback]}
                <span className="sr-only">
                  {' '}
                  {copy.position(snapshot.position.x, snapshot.position.y)}
                </span>
              </span>
            </p>
            <span className="muted small">
              {copy.steps} {snapshot.steps}
            </span>
          </div>
          {snapshot.phase === 'won' ? (
            <section className="result">
              <h2 ref={resultHeading} tabIndex={-1}>
                {copy.won}
              </h2>
              <p>{copy.wonNote}</p>
              <button className="primary" onClick={restart}>
                {copy.restart}
              </button>
            </section>
          ) : (
            <div className="control-row">
              <div className="control-help">
                <p>{copy.controls}</p>
                <p>{copy.touchControls}</p>
              </div>
              <MovementPad onMove={(direction) => controller.move(direction)} />
            </div>
          )}
          <p className="small muted">{copy.prototypeNote}</p>
        </div>
      </div>
    </main>
  );
}
