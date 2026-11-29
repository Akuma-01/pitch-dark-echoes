import { dailyV2, gameConfig, type Difficulty } from '../../shared/config/gameConfig';
import { familyMemberIds } from '../../shared/reunion/family';
import type { ReunionSummary } from '../../shared/reunion/types';
import type { VerifiedResult } from '../../shared/runs/types';
import type { UserRuns } from '../runs/runStore';
import type {
  Standing,
  Leaderboard,
  Streak,
} from '../../shared/community/types';

export const indexKey = 'community:1:index';
export const dayKey = (date: string) => 'community:1:day:' + date;
export const userKey = (user: string) => 'runs:user:1:' + user;
export const reunionId = (round: number) => 'reunion:' + round;
export const reunionKey = (id: string) => 'community:1:' + id;
export type Index = {
  total: number;
  unlocked: boolean;
  dates: Record<string, { count: number; discoveries: number }>;
  pointsVersion?: 1;
  points?: number;
  lifetimePoints?: number;
  reunionRound?: number;
  completedReunions?: number;
  activeReunionId?: string;
  activeReunionUnlockedAtMs?: number;
  lastCompletedReunionId?: string;
};
export type Day = {
  challengeId?: string;
  difficulty?: Difficulty;
  walls: Record<string, number>;
  cells: Record<string, number>;
  players: Standing[];
  histogram: Record<string, number>;
  updatedAtMs: number;
};
export interface Reader {
  get(key: string): Promise<string | undefined>;
}
export async function read<T>(
  reader: Reader,
  key: string,
  empty: T
): Promise<T> {
  const raw = await reader.get(key);
  return raw ? JSON.parse(raw) : empty;
}
export const emptyIndex = (): Index => ({
  total: 0,
  unlocked: false,
  dates: {},
  pointsVersion: 1,
  points: 0,
  lifetimePoints: 0,
  reunionRound: 0,
  completedReunions: 0,
});
export const emptyDay = (): Day => ({
  walls: {},
  cells: {},
  players: [],
  histogram: {},
  updatedAtMs: 0,
});
export function contributionPoints(
  result?: Pick<VerifiedResult, 'difficulty'>
): number {
  if (result?.difficulty) return dailyV2.profiles[result.difficulty].points;
  return gameConfig.community.legacyPoints;
}
export function playerPoints(state: UserRuns): number {
  let total = 0;
  for (const entry of Object.values(state.ranked)) {
    if (entry.status === 'verified' && entry.result)
      total += contributionPoints(entry.result);
  }
  return total;
}
export function migrateIndex(index: Index, now = 0): Index {
  if (index.pointsVersion === 1) return index;
  const target = gameConfig.community.reunionTarget;
  const oldTarget = gameConfig.community.echoTarget;
  index.pointsVersion = 1;
  index.completedReunions = index.completedReunions ?? 0;
  if (index.unlocked || index.total >= oldTarget) {
    const excess = Math.max(0, index.total - oldTarget);
    index.reunionRound = 1;
    index.activeReunionId = reunionId(1);
    index.activeReunionUnlockedAtMs = now;
    index.points = excess;
    index.lifetimePoints = target + excess;
    index.unlocked = true;
  } else {
    const converted = Math.floor((index.total * target) / oldTarget);
    index.reunionRound = 0;
    index.points = converted;
    index.lifetimePoints = converted;
    index.unlocked = false;
  }
  return index;
}
export function tryUnlockReunion(index: Index, now: number): void {
  const target = gameConfig.community.reunionTarget;
  if (!index.activeReunionId && (index.points ?? 0) >= target) {
    index.points = (index.points ?? 0) - target;
    index.reunionRound = (index.reunionRound ?? 0) + 1;
    index.activeReunionId = reunionId(index.reunionRound);
    index.activeReunionUnlockedAtMs = now;
    index.unlocked = true;
  }
}
export function initialReunionSummary(index: Index): ReunionSummary | undefined {
  if (!index.activeReunionId) return undefined;
  return {
    roundId: index.activeReunionId,
    roundNumber: index.reunionRound ?? 1,
    status: 'active',
    familyFound: 0,
    totalMembers: familyMemberIds.length,
    explorersCount: 0,
    mazeDiscoveredPercent: 0,
    unlockedAtMs: index.activeReunionUnlockedAtMs ?? 0,
  };
}
function increment(counts: Record<string, number>, key: string) {
  counts[key] = (counts[key] ?? 0) + 1;
}
export function contribute(index: Index, day: Day, result: VerifiedResult) {
  migrateIndex(index, result.completedAtMs);
  const { userId, effectiveEchoCost, sonarPulses, completionTimeMs } = result;
  if (day.challengeId && day.challengeId !== result.challengeId)
    throw new Error('Community day challenge mismatch.');
  if (day.players.some((player) => player.userId === userId)) return;
  if (result.difficulty) {
    if (!day.challengeId && day.players.length)
      throw new Error('Community day already has historical standings.');
    day.challengeId = result.challengeId;
    day.difficulty = result.difficulty;
  }
  for (const wall of new Set(result.imprintedWallIds))
    increment(day.walls, wall);
  for (const cell of new Set(result.walkedCellIds)) increment(day.cells, cell);
  increment(day.histogram, String(effectiveEchoCost));
  day.players.push({
    userId,
    effectiveEchoCost,
    sonarPulses,
    completionTimeMs,
  });
  day.updatedAtMs = Math.max(day.updatedAtMs, result.completedAtMs);
  index.total++;
  const awarded = contributionPoints(result);
  index.points = (index.points ?? 0) + awarded;
  index.lifetimePoints = (index.lifetimePoints ?? 0) + awarded;
  tryUnlockReunion(index, result.completedAtMs);
  index.dates[result.challengeId.split(':')[0]!] = {
    count: day.players.length,
    discoveries: Object.keys(day.walls).length,
  };
}
export function displayDate(index: Index, today: string) {
  return (
    Object.keys(index.dates)
      .filter(
        (date) =>
          date <= today &&
          index.dates[date]!.count >= gameConfig.community.minFullDay
      )
      .sort()
      .at(-1) ?? today
  );
}
export function standings(day: Day, date: string, user?: string): Leaderboard {
  const sorted = [...day.players].sort(
    (a, b) =>
      a.effectiveEchoCost - b.effectiveEchoCost ||
      a.completionTimeMs - b.completionTimeMs ||
      a.userId.localeCompare(b.userId)
  );
  const i = sorted.findIndex((player) => player.userId === user),
    own = sorted[i];
  return {
    date,
    top: sorted.slice(0, 5),
    ownRank: own ? i + 1 : null,
    ownCost: own?.effectiveEchoCost ?? null,
    percentile: own
      ? Math.round(
          (100 *
            sorted.filter((p) => p.effectiveEchoCost >= own.effectiveEchoCost)
              .length) /
            sorted.length
        )
      : null,
    histogram: day.histogram,
  };
}
export function streak(state: UserRuns, today: string): Streak {
  const dates = new Set(
    Object.entries(state.ranked)
      .filter(([, r]) => r.status === 'verified')
      .map(([id]) => id.split(':')[0]!)
  );
  const completedToday = dates.has(today);
  const dayMs = 86400000;
  let time = Date.parse(today) - (completedToday ? 0 : dayMs),
    current = 0;
  while (dates.has(new Date(time).toISOString().slice(0, 10))) {
    current++;
    time -= dayMs;
  }
  return {
    current,
    completedToday,
    lastDate: [...dates].sort().at(-1) ?? null,
  };
}
