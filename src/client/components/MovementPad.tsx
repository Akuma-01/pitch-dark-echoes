import { copy } from '../../shared/copy';
import type { Direction } from '../../shared/types/maze';

const buttons = [
  { direction: 'N', name: 'north', rotation: 0 },
  { direction: 'W', name: 'west', rotation: 270 },
  { direction: 'S', name: 'south', rotation: 180 },
  { direction: 'E', name: 'east', rotation: 90 },
] as const;

export function MovementPad({
  onHold,
  onRelease,
  onMove,
}: {
  onHold: (pointerId: number, direction: Direction) => void;
  onRelease: (pointerId: number) => void;
  onMove: (direction: Direction) => void;
}) {
  return (
    <div className="dpad" role="group" aria-label={copy.touchControls}>
      {buttons.map(({ direction, name, rotation }) => (
        <button
          key={direction}
          className={name}
          aria-label={copy.directions[direction]}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            onHold(event.pointerId, direction);
          }}
          onPointerMove={(event) => {
            const button = event.currentTarget;
            if (!button.hasPointerCapture(event.pointerId)) return;
            // Touch capture keeps dispatching here after the finger slides off.
            const bounds = button.getBoundingClientRect();
            if (
              event.clientX < bounds.left ||
              event.clientX >= bounds.right ||
              event.clientY < bounds.top ||
              event.clientY >= bounds.bottom
            )
              onRelease(event.pointerId);
          }}
          onPointerUp={(event) => onRelease(event.pointerId)}
          onPointerLeave={(event) => onRelease(event.pointerId)}
          onPointerCancel={(event) => onRelease(event.pointerId)}
          onLostPointerCapture={(event) => onRelease(event.pointerId)}
          onContextMenu={(event) => event.preventDefault()}
          onClick={(event) => {
            // Keyboard and assistive activation can dispatch a click without a pointer.
            if (event.detail === 0) onMove(direction);
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            style={{ transform: `rotate(${rotation}deg)` }}
          >
            <path
              d="m5 13 7-7 7 7M12 6v14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}
