import type { SerializedMaze } from '../challenge/dailyChallenge';
import type { RleAction } from '../runs/actions';
import type { CellPosition } from '../types/maze';
import type { FamilyMemberId } from './family';

export type ReunionDiscovery = {
  memberId: FamilyMemberId;
  position: CellPosition;
  discoveredBy: string;
  discoveredAtMs: number;
  attemptId: string;
};

export type ReunionRoundStatus = 'active' | 'completed';

export type ReunionSummary = {
  roundId: string;
  roundNumber: number;
  status: ReunionRoundStatus;
  familyFound: number;
  totalMembers: number;
  explorersCount: number;
  mazeDiscoveredPercent: number;
  unlockedAtMs: number;
  completedAtMs?: number;
};

export type PublicReunionRound = ReunionSummary & {
  rulesetVersion: number;
  width: number;
  height: number;
  maze: SerializedMaze;
  discoveries: Partial<Record<FamilyMemberId, ReunionDiscovery>>;
  walls: Record<string, number>;
  cells: Record<string, number>;
  updatedAtMs: number;
};

export type ReunionAttemptStatus =
  | 'active'
  | 'completed'
  | 'expired'
  | 'ended';

export type PublicReunionAttempt = {
  attemptId: string;
  roundId: string;
  status: ReunionAttemptStatus;
  startedAtMs: number;
  expiresAtMs: number;
  firstActionAtMs?: number;
  sequence: number;
  actions: RleAction[];
  discoveredByPlayer: FamilyMemberId[];
  sonarPulses: number;
  collisions: number;
  steps: number;
  reason?: string;
};

export type ReunionStateResponse = {
  unlocked: boolean;
  round: PublicReunionRound | null;
  attempt: PublicReunionAttempt | null;
  points: number;
  target: number;
  completedReunions: number;
};

export type ReunionSyncRequest = {
  attemptId: string;
  sequence: number;
  batchId: string;
  actions: RleAction[];
};

export type ReunionSyncResponse = {
  attempt: PublicReunionAttempt;
  round: PublicReunionRound;
  newlyDiscovered: ReunionDiscovery[];
};
