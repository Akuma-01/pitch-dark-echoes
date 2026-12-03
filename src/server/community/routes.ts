import { Hono } from 'hono';
import {
  utcChallengeDate,
  serializeMaze,
} from '../../shared/challenge/dailyChallenge';
import { generateChamber } from '../../shared/challenge/generateMaze';
import { dailyV2, gameConfig } from '../../shared/config/gameConfig';
import type {
  CommunityMap,
  CommunityPreview,
} from '../../shared/community/types';
import type { UserRuns } from '../runs/runStore';
import {
  dayKey,
  displayDate,
  emptyDay,
  emptyIndex,
  indexKey,
  initialReunionSummary,
  migrateIndex,
  playerPoints,
  read,
  reunionKey,
  standings,
  streak,
  userKey,
  type Reader,
} from './community';
import { summarizeRound, type StoredReunionRound } from '../reunion/reunionService';

export function communityRoutes(
  reader: () => Reader,
  identity: () => string | undefined,
  now = () => new Date()
) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.onError((_, c) => c.json({ error: 'Community data unavailable.' }, 503));
  const index = async () => migrateIndex(await read(reader(), indexKey, emptyIndex()));
  const userState = (user: string) =>
    read<UserRuns>(reader(), userKey(user), { ranked: {} });
  app.get('/community/preview', async (c) => {
    const today = utcChallengeDate(now()),
      data = await index(),
      date = displayDate(data, today);
    const summary = data.dates[date];
    const targetRoundId = data.activeReunionId ?? data.lastCompletedReunionId;
    const storedRound = targetRoundId
      ? await read<StoredReunionRound | undefined>(
          reader(),
          reunionKey(targetRoundId),
          undefined
        )
      : undefined;
    const user = identity();
    const ownPoints = user ? playerPoints(await userState(user)) : undefined;
    const todayDay = await read(reader(), dayKey(today), emptyDay());
    const todayCompletions = todayDay.players.length;
    const todayAvgCompletionMs =
      todayCompletions > 0
        ? Math.round(
            todayDay.players.reduce((sum, p) => sum + p.completionTimeMs, 0) /
              todayCompletions
          )
        : undefined;
    const reunionSummary = storedRound
      ? summarizeRound(storedRound)
      : initialReunionSummary(data);
    return c.json<CommunityPreview>({
      today,
      date,
      fallback: date !== today,
      completions: summary?.count ?? 0,
      discoveries: summary?.discoveries ?? 0,
      daysPlayed: Object.keys(data.dates).length,
      total: data.total,
      points: data.points ?? 0,
      target: gameConfig.community.reunionTarget,
      unlocked: Boolean(data.activeReunionId),
      reunionRound: data.reunionRound ?? 0,
      completedReunions: data.completedReunions ?? 0,
      todayCompletions,
      ...(todayAvgCompletionMs === undefined ? {} : { todayAvgCompletionMs }),
      ...(data.activeReunionId ? { activeReunionId: data.activeReunionId } : {}),
      ...(data.lastCompletedReunionId
        ? { lastCompletedReunionId: data.lastCompletedReunionId }
        : {}),
      ...(reunionSummary ? { reunionSummary } : {}),
      ...(ownPoints === undefined ? {} : { ownPoints }),
    });
  });
  app.get('/community/chamber', async (c) => {
    const data = await index();
    if (!data.unlocked && !data.activeReunionId)
      return c.json({ error: 'Chamber locked.' }, 403);
    return c.json(serializeMaze(generateChamber()));
  });
  app.get('/community/map', async (c) => {
    const user = identity();
    if (!user) return c.json({ error: 'Sign in required.' }, 401);
    const today = utcChallengeDate(now()),
      state = await userState(user);
    const rankedOn = (date: string) =>
      Object.entries(state.ranked).find(
        ([id, r]) => id.startsWith(date + ':') && r.status === 'verified'
      )?.[1].result;
    if (!rankedOn(today))
      return c.json({ error: 'Ranked completion required.' }, 403);
    const choice = c.req.query('day') ?? 'latest';
    if (!['today', 'latest'].includes(choice))
      return c.json({ error: 'Invalid day.' }, 400);
    const date = choice === 'today' ? today : displayDate(await index(), today);
    const day = await read(reader(), dayKey(date), emptyDay());
    const dimensions = day.difficulty
      ? dailyV2.profiles[day.difficulty]
      : gameConfig.dailyV1;
    return c.json<CommunityMap>({
      date,
      fallback: today !== date,
      width: dimensions.width,
      height: dimensions.height,
      walls: day.walls,
      cells: day.cells,
      ownWalls: rankedOn(date)?.imprintedWallIds ?? [],
      updatedAtMs: day.updatedAtMs,
    });
  });
  app.get('/leaderboard', async (c) => {
    const today = utcChallengeDate(now()),
      date =
        c.req.query('day') === 'latest'
          ? displayDate(await index(), today)
          : today;
    return c.json(
      standings(
        await read(reader(), dayKey(date), emptyDay()),
        date,
        identity()
      )
    );
  });
  app.get('/player/streak', async (c) => {
    const user = identity();
    if (!user) return c.json({ error: 'Sign in required.' }, 401);
    return c.json(streak(await userState(user), utcChallengeDate(now())));
  });
  return app;
}
