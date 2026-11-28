import { gameConfig, gameplayRules } from '../../shared/config/gameConfig';
import type { CellPosition } from '../../shared/types/maze';
import type { SonarResult } from '../../shared/sonar/traceSonar';

export type Pulse = Readonly<{
  number: number;
  origin: CellPosition;
  startedAtMs: number;
  result: SonarResult;
}>;
const originalRules = gameplayRules({});
export const { expansionMs, pulseLifetimeMs } = originalRules;
export function isExpanding(
  pulse: Pulse,
  now: number,
  duration = expansionMs
): boolean {
  return now >= pulse.startedAtMs && now < pulse.startedAtMs + duration;
}
export function visibleWalls(
  pulses: readonly Pulse[],
  now: number,
  reducedMotion: boolean,
  rules = originalRules
): Map<string, number> {
  const visible = new Map<string, number>();
  for (const pulse of pulses)
    for (const hit of pulse.result.wallArrivalData) {
      const age =
        now - pulse.startedAtMs - hit.arrivalStep * gameConfig.sonarStepMs;
      if (age < 0 || age >= rules.revealHoldMs + gameConfig.revealFadeMs)
        continue;
      const strength =
        reducedMotion || age <= rules.revealHoldMs
          ? 1
          : 1 - (age - rules.revealHoldMs) / gameConfig.revealFadeMs;
      visible.set(hit.wallId, Math.max(strength, visible.get(hit.wallId) ?? 0));
    }
  return visible;
}
