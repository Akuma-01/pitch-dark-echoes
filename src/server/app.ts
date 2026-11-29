import { communityRoutes } from './community/routes';
import { createReunionRoutes } from './reunion/reunionRoutes';
import { ReunionService } from './reunion/reunionService';
import { createRunRoutes } from './runs/runRoutes';
import { RunService } from './runs/runService';
import { redisRunStore } from './runs/runStore';
import { getDailyChallenge } from './challenge/challengeRepository';
import { ChallengeConfigurationError } from './challenge/generateChallenge';
import { Hono } from 'hono';
import { context, reddit, redis, settings } from '@devvit/web/server';
import type { UiResponse } from '@devvit/web/shared';
import { telemetry } from '@devvit/analytics/server/reddit';
import { copy } from '../shared/copy';
import type { BootstrapResponse } from '../shared/types/api';
import { telemetryConfig } from '../shared/config/telemetryConfig';

export const app = new Hono();
app.route(
  '/api/community/reunion',
  createReunionRoutes(
    () =>
      new ReunionService(redis, () => settings.get('MAZE_SEED_SECRET')),
    () => context.userId
  )
);
app.route(
  '/api',
  communityRoutes(
    () => redis,
    () => context.userId
  )
);
app.route(
  '/api/runs',
  createRunRoutes(
    () =>
      new RunService(redisRunStore(redis), () =>
        getDailyChallenge(
          redis,
          () => settings.get('MAZE_SEED_SECRET'),
          new Date()
        )
      ),
    () => context.userId
  )
);

app.get('/api/bootstrap', (c) =>
  c.json<BootstrapResponse>({ mode: 'sonar-prototype' })
);

app.get('/api/challenge', async (c) => {
  c.header('Cache-Control', 'no-store');
  try {
    const daily = await getDailyChallenge(
      redis,
      () => settings.get('MAZE_SEED_SECRET'),
      new Date()
    );
    return c.json(c.req.query('view') === 'summary' ? daily.challenge : daily);
  } catch (error) {
    // Fixed configuration message only; platform exceptions may contain private details.
    if (error instanceof ChallengeConfigurationError)
      console.error(error.message);
    return c.json({ error: copy.dailyUnavailable }, 503);
  }
});

app.post('/internal/menu/post-create', async (c) => {
  try {
    const { username, userId, subredditName } = context;
    if (!username || !userId || !subredditName) {
      return c.json<UiResponse>({ showToast: copy.moderatorOnly }, 403);
    }
    // Menu visibility alone must not authorize a directly callable HTTP route.
    const moderators = await reddit
      .getModerators({ subredditName, username, limit: 1 })
      .all();
    if (!moderators.some((moderator) => moderator.id === userId)) {
      return c.json<UiResponse>({ showToast: copy.moderatorOnly }, 403);
    }
    const post = await reddit.submitCustomPost({
      title: copy.postCreatedTitle,
      entry: 'default',
    });
    return c.json<UiResponse>({
      navigateTo: `https://reddit.com/r/${subredditName}/comments/${post.id}`,
    });
  } catch {
    return c.json<UiResponse>({ showToast: copy.postError }, 503);
  }
});

// The SDK's supplied router is Express-only; this is its App.Ready handler on Hono.
app.post('/api/telemetry/journey/app-ready', async (c) => {
  if (!telemetryConfig.journeysEnabled) return c.body(null, 204);
  try {
    return c.json(await telemetry.appReady());
  } catch {
    return c.json({ error: 'Telemetry unavailable' }, 503);
  }
});
