import { gameConfig } from '../config/gameConfig';
import type { SonarResult, WallArrival } from '../sonar/traceSonar';
import type { RulesVersion } from '../types/maze';

export type WallHistory = Readonly<{ detections: number; imprinted: boolean }>;
export type ImprintHistory = Readonly<{
  pulseNumber: number;
  walls: ReadonlyMap<string, WallHistory>;
}>;
export function emptyImprintHistory(): ImprintHistory {
  return { pulseNumber: 0, walls: new Map() };
}
export function imprintRadius(pulseNumber: number): number {
  if (!Number.isSafeInteger(pulseNumber) || pulseNumber < 1)
    throw new Error('Invalid pulse number.');
  const radii = gameConfig.imprintRadiiCells;
  return Math.min(
    radii[Math.min(pulseNumber - 1, radii.length - 1)]!,
    gameConfig.imprintMaxRadiusCells
  );
}
export function applyImprintPulse(
  history: ImprintHistory,
  pulseNumber: number,
  result: SonarResult,
  rulesVersion: RulesVersion = 1,
  maxRadius: number = gameConfig.imprintMaxRadiusCells
): {
  history: ImprintHistory;
  newlyImprinted: readonly WallArrival[];
} {
  if (pulseNumber !== history.pulseNumber + 1)
    throw new Error('Imprint pulses must be consecutive.');
  const radius = Math.min(maxRadius, imprintRadius(pulseNumber));
  const nearest = new Map<string, WallArrival>();
  for (const hit of result.wallArrivalData) {
    const previous = nearest.get(hit.wallId);
    if (!previous || hit.distanceUnits < previous.distanceUnits)
      nearest.set(hit.wallId, hit);
  }
  const walls = new Map(history.walls);
  const newlyImprinted: WallArrival[] = [];
  for (const [id, hit] of nearest) {
    const previous = walls.get(id);
    const detections = (previous?.detections ?? 0) + 1;
    const eligible =
      detections >= gameConfig.imprintDetections[rulesVersion] &&
      hit.distanceUnits <= radius;
    if (eligible && !previous?.imprinted) newlyImprinted.push(hit);
    walls.set(id, {
      detections,
      imprinted: Boolean(previous?.imprinted || eligible),
    });
  }
  return { history: { pulseNumber, walls }, newlyImprinted };
}
