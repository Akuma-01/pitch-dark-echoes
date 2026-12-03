import { gameConfig } from '../../shared/config/gameConfig';
import type { Direction } from '../../shared/types/maze';

export type JoystickResolution = Readonly<{
  direction: Direction | undefined;
  thumbX: number;
  thumbY: number;
  active: boolean;
}>;

const switchFactor = Math.tan(
  Math.PI / 4 + gameConfig.joystick.hysteresisRadians / 2
);

/**
 * Resolves raw pointer offsets relative to the joystick center into:
 * - A freely-moving, radially-clamped 2D thumb offset for smooth visual feedback
 * - A snapped 4-way cardinal direction with a configurable dead zone and
 *   diagonal hysteresis to prevent flickering near 45-degree boundaries.
 */
export function resolveJoystickInput(
  dx: number,
  dy: number,
  maxRadius: number,
  previousDirection?: Direction,
  deadZoneRatio = gameConfig.joystick.deadZoneRatio
): JoystickResolution {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || maxRadius <= 0) {
    return { direction: undefined, thumbX: 0, thumbY: 0, active: false };
  }
  const distance = Math.hypot(dx, dy);
  const scale = distance > maxRadius ? maxRadius / distance : 1;
  const thumbX = dx * scale;
  const thumbY = dy * scale;

  if (distance < maxRadius * deadZoneRatio) {
    return { direction: undefined, thumbX, thumbY, active: false };
  }

  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  let direction: Direction;

  if (previousDirection === 'E' || previousDirection === 'W') {
    if (previousDirection === 'E' && dx < 0 && ax >= ay) {
      direction = 'W';
    } else if (previousDirection === 'W' && dx > 0 && ax >= ay) {
      direction = 'E';
    } else if (ay > ax * switchFactor) {
      direction = dy > 0 ? 'S' : 'N';
    } else {
      direction = dx >= 0 ? 'E' : 'W';
    }
  } else if (previousDirection === 'N' || previousDirection === 'S') {
    if (previousDirection === 'N' && dy > 0 && ay >= ax) {
      direction = 'S';
    } else if (previousDirection === 'S' && dy < 0 && ay >= ax) {
      direction = 'N';
    } else if (ax > ay * switchFactor) {
      direction = dx > 0 ? 'E' : 'W';
    } else {
      direction = dy >= 0 ? 'S' : 'N';
    }
  } else if (ax >= ay) {
    direction = dx >= 0 ? 'E' : 'W';
  } else {
    direction = dy >= 0 ? 'S' : 'N';
  }

  return { direction, thumbX, thumbY, active: true };
}
