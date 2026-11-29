import assert from 'node:assert/strict';
import { keysToExit } from './daily-route.mjs';

export async function checkUnlockedChamber(server, page, url, capture) {
  const { chamberReview } = await server.ssrLoadModule(
    '/@fs/' + process.cwd() + '/tests/helpers/chamberReview.ts'
  );
  const api = await chamberReview();
  const preview = async () => (await api.request('/community/preview')).json();
  const unlocked = await preview();
  assert.equal(unlocked.total, unlocked.target);
  const writes = [];
  const pattern = /\/api\/(?:community\/|runs\/|player\/|leaderboard\b)/;
  await page.route(pattern, async (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (request.method() !== 'GET') writes.push(pathname);
    const response = await api.request(pathname.slice('/api'.length) + search, {
      method: request.method(),
      body: request.postData() ?? undefined,
    });
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  try {
    await page.goto(url + 'splash.html');
    await page.getByText('The Reunion is open.').waitFor();
    await capture('chamber-unlocked-entry');
    await page.getByRole('button', { name: 'Enter the maze' }).click();
    const ranked = page.getByRole('button', { name: 'Start ranked attempt' });
    const enter = page.getByRole('button', { name: 'Enter The Reunion' });
    await ranked.waitFor();
    await enter.waitFor();
    await capture('chamber-unlocked-lobby');
    await enter.click();
    const startExplore = page.getByRole('button', {
      name: 'Start exploration',
    });
    await startExplore.waitFor();
    await startExplore.click();
    await page.getByText('Community exploration · 5 min').waitFor();
    await page.getByRole('button', { name: 'Send echo', exact: true }).click();
    await page.waitForTimeout(750);
    await capture('chamber-playing');
    await page.getByRole('button', { name: 'Back to daily' }).click();
    await startExplore.waitFor({ state: 'hidden' }).catch(() => {});
    await page.getByRole('button', { name: 'Back to daily' }).click();
    await ranked.waitFor();
    await page.reload();
    await ranked.waitFor();
    await enter.waitFor();
    assert.deepEqual(
      writes.filter((p) => !p.startsWith('/api/community/reunion/')),
      []
    );
    assert.deepEqual(await preview(), unlocked);
    assert.equal(
      (await (await api.request('/runs/active')).json()).rankedAvailable,
      true
    );
  } finally {
    await page.unroute(pattern);
  }
}
