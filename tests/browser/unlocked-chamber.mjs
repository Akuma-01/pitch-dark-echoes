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
    await page.getByText('The Forgotten Chamber is open.').waitFor();
    await capture('chamber-unlocked-entry');
    await page.getByRole('button', { name: 'Enter the maze' }).click();
    const ranked = page.getByRole('button', { name: 'Start ranked attempt' });
    const enter = page.getByRole('button', { name: 'Enter Forgotten Chamber' });
    await ranked.waitFor();
    await enter.waitFor();
    await capture('chamber-unlocked-lobby');
    const response = page.waitForResponse('**/api/community/chamber');
    await enter.click();
    const maze = await (await response).json();
    assert.equal(maze.challengeId, 'chamber:v1');
    await page.getByText('Forgotten Chamber · unranked').waitFor();
    await page.getByRole('button', { name: 'Send echo', exact: true }).click();
    await page.waitForTimeout(750);
    await capture('chamber-playing');
    await page.locator('main.game').focus();
    for (const key of keysToExit(maze)) {
      await page.keyboard.press(key);
      await page.waitForTimeout(170);
    }
    await page.getByText('Chamber exit found.').waitFor();
    await capture('chamber-complete');
    await page.getByRole('button', { name: 'Back to daily' }).click();
    await ranked.waitFor();
    await page.reload();
    await ranked.waitFor();
    await enter.waitFor();
    assert.deepEqual(writes, []);
    assert.deepEqual(await preview(), unlocked);
    assert.equal(
      (await (await api.request('/runs/active')).json()).rankedAvailable,
      true
    );
  } finally {
    await page.unroute(pattern);
  }
}
