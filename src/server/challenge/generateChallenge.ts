import { createHash, createHmac } from 'node:crypto';
import {
  challengeId,
  serializeMaze,
  type ChallengeResponse,
} from '../../shared/challenge/dailyChallenge';
import { generateMazeV1 } from '../../shared/challenge/generateMaze';
import type { CompactMaze } from '../../shared/maze/compactMaze';
import { gameConfig } from '../../shared/config/gameConfig';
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
    return {
      challenge: {
        id,
        utcDate: date,
        generatorVersion: version,
        title: copy.dailyTitle,
        modifier: 'mirrors',
        width: maze.width,
        height: maze.height,
        layoutHash: layoutHash(maze),
      },
      maze: serializeMaze(maze),
    };
  }
  throw new Error('Daily maze generation exhausted its retry budget.');
}
