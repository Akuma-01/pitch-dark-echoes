import type { ReunionSummary } from '../reunion/types';

export type Standing = {
  userId: string;
  effectiveEchoCost: number;
  sonarPulses: number;
  completionTimeMs: number;
};
export type CommunityPreview = {
  today: string;
  date: string;
  fallback: boolean;
  completions: number;
  discoveries: number;
  daysPlayed: number;
  total: number;
  points: number;
  target: number;
  unlocked: boolean;
  reunionRound: number;
  completedReunions: number;
  activeReunionId?: string;
  lastCompletedReunionId?: string;
  reunionSummary?: ReunionSummary;
  ownPoints?: number;
  todayCompletions?: number;
  todayAvgCompletionMs?: number;
};
export type CommunityMap = {
  date: string;
  fallback: boolean;
  width: number;
  height: number;
  walls: Record<string, number>;
  cells: Record<string, number>;
  ownWalls: string[];
  updatedAtMs: number;
};
export type Leaderboard = {
  date: string;
  top: Standing[];
  ownRank: number | null;
  ownCost: number | null;
  percentile: number | null;
  histogram: Record<string, number>;
};
export type Streak = {
  current: number;
  lastDate: string | null;
  completedToday: boolean;
};
