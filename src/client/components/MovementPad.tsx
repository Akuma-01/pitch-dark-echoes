import { copy } from '../../shared/copy';
import type { Direction } from '../../shared/types/maze';

const buttons = [
  { direction: 'N', name: 'north', rotation: 0 },
  { direction: 'W', name: 'west', rotation: 270 },
  { direction: 'S', name: 'south', rotation: 180 },
  { direction: 'E', name: 'east', rotation: 90 },
] as const;

export function MovementPad({
  onMove,
}: {
  onMove: (direction: Direction) => void;
}) {
  return (
    <div className="dpad" role="group" aria-label={copy.touchControls}>
      {buttons.map(({ direction, name, rotation }) => (
        <button
          key={direction}
          className={name}
          aria-label={copy.directions[direction]}
          onClick={() => onMove(direction)}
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
