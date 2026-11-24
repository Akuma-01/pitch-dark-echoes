import { Hono } from 'hono';
import { strict as assert } from 'node:assert';
import { communityRoutes } from '../../src/server/community/routes';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { fixture, winning } from './runFixture';

export async function chamberReview() {
  const f = fixture();
  const identity = () => 'chamber-reviewer';
  const api = new Hono()
    .route(
      '/runs',
      createRunRoutes(() => f.service, identity)
    )
    .route(
      '/',
      communityRoutes(
        () => f.redis,
        identity,
        () => new Date(f.now())
      )
    );

  for (let i = 0; i < gameConfig.community.echoTarget; i++) {
    const user = 'fixture-player-' + i;
    const run = await f.service.start(user, 'ranked', 'start');
    f.advance(8000);
    if (i === gameConfig.community.echoTarget - 1) {
      assert.equal((await api.request('/community/chamber')).status, 403);
    }
    const result = await f.service.submit(user, run.runId, winning);
    assert.equal(result.status, 'verified');
  }
  return api;
}
