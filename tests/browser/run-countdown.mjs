import assert from 'node:assert/strict';
import { Hono } from 'hono';

export async function checkRunCountdown(server, page, url, capture) {
  const { fixture } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/tests/helpers/runFixture.ts'
  );
  const { createRunRoutes } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/src/server/runs/runRoutes.ts'
  );
  const { communityRoutes } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/src/server/community/routes.ts'
  );
  const f = fixture(3);
  const identity = () => 'timer-review';
  const api = new Hono()
    .get('/challenge', (c) => c.json(f.challenge.challenge))
    .route(
      '/runs',
      createRunRoutes(() => f.service, identity, f.now)
    )
    .route(
      '/',
      communityRoutes(
        () => f.redis,
        identity,
        () => new Date(f.now())
      )
    );
  const pattern = /\/api\/(?:challenge\b|community\/|runs\/|player\/|leaderboard\b)/;
  await page.route(pattern, async (route) => {
    const req = route.request();
    const { pathname, search } = new URL(req.url());
    const res = await api.request(pathname.slice('/api'.length) + search, {
      method: req.method(),
      body: req.postData() ?? undefined,
    });
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers),
      body: await res.text(),
    });
  });
  try {
    await page.goto(url + 'game.html');
    await page.getByRole('button', { name: 'Start ranked attempt' }).click();
    const timer = page.getByRole('timer');
    await timer.waitFor();
    assert.equal(await timer.innerText(), '05:00');
    f.advance(360000);
    const ack = page.waitForResponse('**/api/runs/sync');
    await page.getByRole('button', { name: 'Send echo', exact: true }).click();
    assert.equal((await ack).status(), 200);
    const first = (await f.service.active('timer-review')).run;
    f.advance(245000);
    await page.reload();
    await page.locator('[role=timer][data-warning=low]').waitFor();
    f.advance(54000);
    await page.reload();
    await page.locator('[role=timer][data-warning=urgent]').waitFor();
    f.advance(1000);
    await page.getByRole('heading', { name: 'Time’s up' }).waitFor();
    await page.getByText(/Time survived 05:00 · Saved 1 echo/).waitFor();
    assert.equal((await api.request('/community/map?day=today')).status, 403);
    await capture('timeout');
    await page.getByRole('button', { name: 'Start practice' }).click();
    await timer.waitFor();
    assert.equal(await timer.innerText(), '05:00');
    const next = (await f.service.active('timer-review')).run;
    assert.notEqual(next.runId, first.runId);
    assert.equal(next.mode, 'practice');
  } finally {
    await page.unroute(pattern);
  }
}
