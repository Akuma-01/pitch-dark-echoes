import { describe, expect, it } from 'vitest';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { fixture, winning } from '../helpers/runFixture';
import { gameConfig } from '../../src/shared/config/gameConfig';

describe('authenticated run endpoints', () => {
  it('uses context identity, rejects score fields and validates bodies before replay', async () => {
    const f = fixture();
    let user: string | undefined;
    const app = createRunRoutes(
      () => f.service,
      () => user
    );
    const post = (path: string, body: unknown) =>
      app.request(path, { method: 'POST', body: JSON.stringify(body) });
    expect(
      (await post('/start', { mode: 'ranked', requestId: 's', userId: 'fake' }))
        .status
    ).toBe(401);
    user = 'owner';
    expect(
      (await post('/start', { mode: 'ranked', requestId: 's', userId: 'fake' }))
        .status
    ).toBe(400);
    const run = await (
      await post('/start', { mode: 'ranked', requestId: 's' })
    ).json();
    expect((await app.request('/active')).headers.get('Cache-Control')).toBe(
      'no-store'
    );
    expect(
      (await post('/submit', { runId: run.runId, actions: winning, score: 0 }))
        .status
    ).toBe(400);
    expect(
      (
        await post('/sync', {
          runId: run.runId,
          sequence: 1.1,
          batchId: 'b',
          actions: [],
        })
      ).status
    ).toBe(400);
    expect(
      (
        await post('/sync', {
          runId: run.runId,
          sequence: 1,
          batchId: 'b',
          actions: [{ type: 'move', direction: 'N', steps: NaN }],
        })
      ).status
    ).toBe(400);
    user = 'other';
    f.advance(10000);
    expect(
      (await post('/submit', { runId: run.runId, actions: winning })).status
    ).toBe(404);
    user = 'owner';
    const result = await post('/submit', {
      runId: run.runId,
      actions: winning,
    });
    expect(result.status).toBe(200);
    expect((await result.json()).status).toBe('verified');
  });
  it('limits actual UTF-8 payload bytes and contains transport/Redis errors', async () => {
    const f = fixture(),
      app = createRunRoutes(
        () => f.service,
        () => 'a'
      );
    expect(
      (
        await app.request('/submit', {
          method: 'POST',
          body: ' '.repeat(gameConfig.run.maxPayloadBytes + 1),
        })
      ).status
    ).toBe(413);
    expect(
      (
        await app.request('/submit', {
          method: 'POST',
          body: '€'.repeat(50000),
        })
      ).status
    ).toBe(413);
    expect(
      (await app.request('/start', { method: 'POST', body: '{' })).status
    ).toBe(400);
    f.redis.fault = 'get';
    const failed = await app.request('/active');
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain('injected');
  });
});
