import type { Difficulty } from '../config/gameConfig';
import type { ChallengeResponse } from '../challenge/dailyChallenge';
import type { RleAction } from './actions';
export type RunMode = 'ranked' | 'practice';
export type RunStatus = 'active' | 'verified' | 'rejected' | 'expired';
export type VerifiedResult = {
  userId: string;
  challengeId: string;
  difficulty?: Difficulty;
  sonarPulses: number;
  collisions: number;
  effectiveEchoCost: number;
  completionTimeMs: number;
  completedAtMs: number;
  imprintedWallIds: string[];
  walkedCellIds: string[];
};
export type PublicRun = {
  runId: string;
  mode: RunMode;
  status: RunStatus;
  startedAtMs: number;
  expiresAtMs: number;
  firstActionAtMs?: number;
  sequence: number;
  actions: RleAction[];
  challenge: ChallengeResponse;
  result?: VerifiedResult;
  reason?: string;
};
export type ActiveResponse = {
  run: PublicRun | null;
  rankedAvailable: boolean;
};
export type SyncRequest = {
  runId: string;
  sequence: number;
  batchId: string;
  actions: RleAction[];
};
