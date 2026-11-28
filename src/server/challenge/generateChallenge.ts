import { createHash, createHmac } from 'node:crypto';
import {
  challengeId,
  serializeMaze,
  type ChallengeResponse,
} from '../../shared/challenge/dailyChallenge';
import {
  generateMazeV1,
  generateMazeV2,
} from '../../shared/challenge/generateMaze';
import type { CompactMaze } from '../../shared/maze/compactMaze';
import {
  dailyV2,
  difficulties,
  gameplayRules,
  gameConfig,
  type Difficulty,
} from '../../shared/config/gameConfig';
import { copy } from '../../shared/copy';

export class ChallengeConfigurationError extends Error {
  constructor() {
    super('MAZE_SEED_SECRET must be configured as a global app secret.');
  }
}
export function requireSeedSecret(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new ChallengeConfigurationError();
  return value;
}
export function layoutHash(maze: CompactMaze): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        maze.generatorVersion,
        maze.width,
        maze.height,
        maze.start.x,
        maze.start.y,
        maze.exit.x,
        maze.exit.y,
        Array.from(maze.cells),
        // Selection weights affect future draws only. The digest binds the
        // published geometry and the gameplay profile used to replay it.
        ...(maze.difficulty ? [maze.difficulty, gameplayRules(maze)] : []),
        // Preserve the deployed v1 digest. A v1 server must reject newer rules on rollback.
        ...(maze.rulesVersion === undefined || maze.rulesVersion === 1
          ? []
          : [maze.rulesVersion]),
      ])
    )
    .digest('hex');
}
export function deriveSeed(
  secret: string,
  date: string,
  version: number,
  retry: number
): number {
  requireSeedSecret(secret);
  const id = challengeId(date, version);
  if (!Number.isSafeInteger(retry) || retry < 0)
    throw new Error('Invalid generation retry.');
  return createHmac('sha256', secret)
    .update(`pitch-dark:daily:${id}:retry:${retry}`)
    .digest()
    .readUInt32BE(0);
}
export function generateChallenge(
  date: string,
  secret: string,
  version = 1
): ChallengeResponse {
  requireSeedSecret(secret);
  const id = challengeId(date, version);
  if (version === 2)
    return profileChallenge(date, id, secret, chooseDifficulty(secret, date));
  if (version !== 1) throw new Error('Unsupported generator version.');
  for (
    let retry = 0;
    retry < gameConfig.dailyV1.maxGenerationAttempts;
    retry++
  ) {
    let maze: CompactMaze;
    try {
      maze = {
        ...generateMazeV1(deriveSeed(secret, date, version, retry), id),
        rulesVersion: gameConfig.dailyRulesVersion,
      };
    } catch {
      continue;
    }
    return response(date, maze);
  }
  throw new Error('Daily maze generation exhausted its retry budget.');
}

function response(date: string, maze: CompactMaze): ChallengeResponse {
  return {
    challenge: {
      id: maze.challengeId,
      ...(maze.difficulty ? { difficulty: maze.difficulty } : {}),
      utcDate: date,
      generatorVersion: maze.generatorVersion,
      title: copy.dailyTitle,
      modifier: 'mirrors',
      width: maze.width,
      height: maze.height,
      layoutHash: layoutHash(maze),
    },
    maze: serializeMaze(maze),
  };
}

export function chooseDifficulty(secret: string, date: string): Difficulty {
  const id = challengeId(date, 2);
  let roll =
    createHmac('sha256', requireSeedSecret(secret))
      .update('pitch-dark:difficulty:' + id)
      .digest()
      .readUInt32BE(0) % 100;
  for (const difficulty of difficulties) {
    roll -= dailyV2.profiles[difficulty].weight;
    if (roll < 0) return difficulty;
  }
  throw new Error('Invalid difficulty weights.');
}

function profileChallenge(
  date: string,
  id: string,
  key: string,
  difficulty: Difficulty
): ChallengeResponse {
  for (let retry = 0; retry < dailyV2.maxGenerationAttempts; retry++) {
    const seed = createHmac('sha256', key)
      .update('pitch-dark:layout:' + id + ':retry:' + retry)
      .digest()
      .readUInt32BE(0);
    try {
      return response(date, generateMazeV2(seed, id, difficulty));
    } catch (error) {
      if (retry === dailyV2.maxGenerationAttempts - 1) throw error;
    }
  }
  throw new Error('No generation attempts configured.');
}

export function generatePractice(
  daily: ChallengeResponse,
  difficulty: Difficulty
): ChallengeResponse {
  const date = daily.challenge.utcDate;
  // The published digest seeds unranked variants without reading an app secret again.
  return profileChallenge(
    date,
    challengeId(date, 2) + ':practice:' + difficulty,
    daily.challenge.layoutHash,
    difficulty
  );
}
