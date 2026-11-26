import assert from 'node:assert/strict';

export async function checkRunCountdown(server, page, url) {
  const { fixture } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/tests/helpers/runFixture.ts'
  );
  const { createRunRoutes } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/src/server/runs/runRoutes.ts'
  );
  const f = fixture(3);
  const api = createRunRoutes(
    () => f.service,
    () => 'timer-review',
    f.now
  );
  const pattern = '**/api/runs/**';
  await page.route(pattern, async (route) => {
    const req = route.request();
    const res = await api.request(
      new URL(req.url()).pathname.slice('/api/runs'.length),
      {
        method: req.method(),
        body: req.postData() ?? undefined,
      }
    );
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
