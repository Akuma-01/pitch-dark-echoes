import {
  decodeMaze,
  challengeId,
  utcChallengeDate,
  type ChallengeResponse,
} from '../../shared/challenge/dailyChallenge';
import {
  generateChallenge,
  layoutHash,
  requireSeedSecret,
} from './generateChallenge';

import { dailyV2 } from '../../shared/config/gameConfig';

export interface ChallengeStore {
  hGet(key: string, field: string): Promise<string | undefined>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
}
const collection = 'challenges:daily:1';
function readRecord(raw: string, date: string): ChallengeResponse {
  const value = JSON.parse(raw) as ChallengeResponse;
  const maze = decodeMaze(value.maze),
    challenge = value.challenge;
  if (
    challenge.utcDate !== date ||
    challenge.id !== challengeId(date, challenge.generatorVersion) ||
    maze.challengeId !== challenge.id ||
    maze.generatorVersion !== challenge.generatorVersion ||
    maze.difficulty !== challenge.difficulty ||
    maze.width !== challenge.width ||
    maze.height !== challenge.height ||
    layoutHash(maze) !== challenge.layoutHash
  )
    throw new Error('Stored challenge integrity failure.');
  return value;
}
export async function getDailyChallenge(
  store: ChallengeStore,
  getSecret: () => Promise<unknown>,
  now: Date
): Promise<ChallengeResponse> {
  const date = utcChallengeDate(now);
  const existing = await store.hGet(collection, date);
  if (existing !== undefined) return readRecord(existing, date);
  const version = date >= dailyV2.startsOn ? 2 : 1;
  const candidate = generateChallenge(
    date,
    requireSeedSecret(await getSecret()),
    version
  );
  // One atomic field holds both metadata and layout. A retry always reads the winner.
  await store.hSetNX(collection, date, JSON.stringify(candidate));
  const published = await store.hGet(collection, date);
  if (published === undefined)
    throw new Error('Daily challenge was not persisted.');
  return readRecord(published, date);
}
