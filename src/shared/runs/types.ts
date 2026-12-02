import type { Difficulty } from '../config/gameConfig';
import type { ChallengeResponse } from '../challenge/dailyChallenge';
import type { RleAction } from './actions';
export type RunMode = 'ranked' | 'practice';
export type RunStatus = 'active' | 'verified' | 'rejected' | 'expired';
export type VerificationState =
  | 'submitting'
  | 'verified'
  | 'pending'
  | 'rejected'
  | 'already_recorded';
export type VerificationReasonCode =
  | 'OK'
  | 'ALREADY_RECORDED'
  | 'NETWORK_ERROR'
  | 'REQUEST_TIMEOUT'
  | 'SERVER_UNAVAILABLE'
  | 'AUTH_REQUIRED'
  | 'PAYLOAD_TOO_LARGE'
  | 'REPLAY_MISMATCH'
  | 'INVALID_ACTIONS'
  | 'TOO_FAST'
  | 'NO_SONAR'
  | 'NOT_COMPLETED'
  | 'RUN_EXPIRED'
  | 'RUN_NOT_FOUND'
  | 'RUN_CONFLICT';
export type VerificationStatus = {
  state: VerificationState;
  reasonCode?: VerificationReasonCode;
  message?: string;
  retried?: boolean;
};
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
  verificationState?: VerificationState;
  reasonCode?: VerificationReasonCode;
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
