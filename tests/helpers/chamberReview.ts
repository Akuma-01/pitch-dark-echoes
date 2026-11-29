import { Hono } from 'hono';
import { strict as assert } from 'node:assert';
import { communityRoutes } from '../../src/server/community/routes';
import { createReunionRoutes } from '../../src/server/reunion/reunionRoutes';
import { ReunionService } from '../../src/server/reunion/reunionService';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { fixture, winning } from './runFixture';

export async function chamberReview() {
  const f = fixture();
  const identity = () => 'chamber-reviewer';
  const reunion = new ReunionService(
    f.redis,
    async () => 'reunion-review-secret',
    f.now
  );
  const api = new Hono()
    .route(
      '/runs',
      createRunRoutes(() => f.service, identity)
    )
    .route(
      '/community/reunion',
      createReunionRoutes(() => reunion, identity, f.now)
    )
    .route(
      '/',
      communityRoutes(
        () => f.redis,
        identity,
        () => new Date(f.now())
      )
    );

  for (let i = 0; i < gameConfig.community.reunionTarget; i++) {
    const user = 'fixture-player-' + i;
    const run = await f.service.start(user, 'ranked', 'start');
    f.advance(8000);
    if (i === gameConfig.community.reunionTarget - 1) {
      assert.equal((await api.request('/community/chamber')).status, 403);
    }
    const result = await f.service.submit(user, run.runId, winning);
    assert.equal(result.status, 'verified');
  }
  return api;
}
