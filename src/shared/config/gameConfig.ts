export const gameConfig = {
  community: {
    minFullDay: 3,
    echoTarget: 20,
    reunionTarget: 100,
    legacyPoints: 1,
  },
  chamberV1: { seed: 43581, width: 14, height: 14, mirrorCount: 10 },
  reunionV1: {
    width: 19,
    height: 19,
    minTurns: 24,
    minBranches: 14,
    minDeadEndPercent: 7,
    maxDeadEndPercent: 25,
    mirrorCount: 22,
    sonarRangeCells: 6,
    imprintMaxRadiusCells: 4,
    revealHoldMs: 2800,
    minTargetDistanceFromStart: 7,
    minTargetSeparation: 6,
    maxGenerationAttempts: 64,
    checkpointActions: 8,
    idleFlushMs: 450,
  },
  run: {
    requestTimeoutMs: 10000,
    challengeDurationMs: 5 * 60 * 1000,
    maxDurationMs: 2 * 60 * 60 * 1000,
    maxActions: 20000,
    maxEntries: 2000,
    maxRleSteps: 500,
    maxPulses: 250,
    maxReplayOperations: 300000,
    maxPayloadBytes: 128 * 1024,
    checkpointActions: 50,
    maxBatches: 1000,
    collisionsPerEcho: 5,
  },
  // Frozen v1 parameters: introduce a new version rather than changing published layouts.
  dailyV1: {
    width: 10,
    height: 10,
    minRouteCells: 40,
    maxRouteCells: 80,
    minDeadEndPercent: 5,
    maxDeadEndPercent: 25,
    mirrorCount: 6,
    maxGenerationAttempts: 32,
  },
  moveCooldownMs: 150,
  joystick: {
    deadZoneRatio: 0.18,
    hysteresisRadians: 0.18,
    maxVisualDtMs: 50,
  },
  sonarRangeCells: 6,
  dailyRulesVersion: 3,
  imprintDetections: { 1: 2, 2: 3, 3: 3, 4: 3, 5: 3 },
  imprintMaxRadiusCells: 6,
  imprintRadiiCells: [0, 2, 3, 4, 5, 6],
  reflectionFrequencyHz: 880,
  reflectionEndFrequencyHz: 440,
  reflectionDurationMs: 100,
  mirrorHighlightMs: 240,
  reflectionGain: 0.04,
  sonarStepMs: 120,
  sonarCooldownMs: 300,
  sonarMovementPercent: 55,
  revealHoldMs: 1400,
  revealFadeMs: 700,
  pingFrequencyHz: 660,
  pingEndFrequencyHz: 220,
  pingDurationMs: 180,
  pingAttackMs: 8,
  pingGain: 0.08,
  pingEndGain: 0.001,
  prototypeWidth: 6,
  prototypeHeight: 6,
} as const;

export const difficulties = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof difficulties)[number];

export function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((id) => id === value);
}

export const dailyV2 = {
  startsOn: '2026-11-27',
  maxGenerationAttempts: 48,
  profiles: {
    easy: {
      width: 9,
      height: 9,
      minRouteCells: 25,
      maxRouteCells: 62,
      minTurns: 7,
      minBranches: 3,
      minDeadEndPercent: 5,
      maxDeadEndPercent: 22,
      mirrorCount: 3,
      sonarRangeCells: 8,
      imprintMaxRadiusCells: 5,
      revealHoldMs: 4300,
      weight: 30,
      points: 1,
    },
    medium: {
      width: 13,
      height: 13,
      minRouteCells: 63,
      maxRouteCells: 126,
      minTurns: 19,
      minBranches: 8,
      minDeadEndPercent: 6,
      maxDeadEndPercent: 22,
      mirrorCount: 10,
      sonarRangeCells: 6,
      imprintMaxRadiusCells: 4,
      revealHoldMs: 2800,
      weight: 45,
      points: 2,
    },
    hard: {
      width: 17,
      height: 17,
      minRouteCells: 127,
      maxRouteCells: 201,
      minTurns: 38,
      minBranches: 16,
      minDeadEndPercent: 7,
      maxDeadEndPercent: 22,
      mirrorCount: 23,
      sonarRangeCells: 4,
      imprintMaxRadiusCells: 3,
      revealHoldMs: 1300,
      weight: 25,
      points: 3,
    },
  },
} as const;

// Rules v4 pins these profiles; rules v5 pins The Reunion profile. Publish a new revision before changing them.
export function gameplayRules(maze: {
  difficulty?: Difficulty;
  rulesVersion?: number;
}) {
  const profile =
    maze.rulesVersion === 5
      ? gameConfig.reunionV1
      : maze.difficulty
        ? dailyV2.profiles[maze.difficulty]
        : gameConfig;
  const expansionMs = profile.sonarRangeCells * gameConfig.sonarStepMs;
  return {
    sonarRangeCells: profile.sonarRangeCells,
    imprintMaxRadiusCells: profile.imprintMaxRadiusCells,
    revealHoldMs: profile.revealHoldMs,
    challengeDurationMs: gameConfig.run.challengeDurationMs,
    expansionMs,
    pulseLifetimeMs:
      expansionMs + profile.revealHoldMs + gameConfig.revealFadeMs,
  };
}
