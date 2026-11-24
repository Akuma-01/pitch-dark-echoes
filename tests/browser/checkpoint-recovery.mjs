import assert from 'node:assert/strict';
import { keysToExit } from './daily-route.mjs';

// The identity walkthrough has sent two echoes. Reach the 50-action checkpoint
// with real moves, finishing two cells along the solution so reload is observable.
export async function checkCheckpointRecovery(page, url, capture) {
  const active = async () =>
    (await (await page.request.get(url + 'api/runs/active')).json()).run;
  const initial = await active();
  const route = keysToExit(initial.challenge.maze);
  const first = route[0];
  const back = {
    ArrowUp: 'ArrowDown',
    ArrowLeft: 'ArrowRight',
    ArrowDown: 'ArrowUp',
    ArrowRight: 'ArrowLeft',
  }[first];
  const batches = [];
  await page.route('**/api/runs/sync', async (request) => {
    batches.push(request.request().postDataJSON());
    if (batches.length === 1) {
      const saved = await request.fetch();
      assert.equal(saved.status(), 200);
      await request.abort('connectionreset');
    } else await request.continue();
  });
  await page.locator('main.game').focus();
  const keys = [
    ...Array.from({ length: 23 }, () => [first, back]).flat(),
    ...route.slice(0, 2),
  ];
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(170);
  }
  const retry = page.getByRole('button', { name: 'Retry saving' });
  await retry.waitFor();
  await capture('save-retry');
  const checkpoint = await active();
  assert.equal(checkpoint.runId, initial.runId);
  assert.equal(checkpoint.sequence, initial.sequence + 1);
  assert.equal(
    checkpoint.actions.reduce((count, a) => count + (a.steps ?? 1), 0),
    50
  );
  assert.equal(checkpoint.actions.filter((a) => a.type === 'sonar').length, 2);
  const position = await page.locator('.feedback .sr-only').innerText();
  await retry.click();
  await retry.waitFor({ state: 'hidden' });
  assert.ok(
    await page
      .locator('main.game')
      .evaluate((el) => el === document.activeElement)
  );
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[1], batches[0]);
  assert.deepEqual(await active(), checkpoint);
  await page.unroute('**/api/runs/sync');
  // Exercise a fresh webview that has the server checkpoint but no local run log.
  await page.evaluate(
    (id) => localStorage.removeItem('pitch-dark:run:' + id),
    initial.runId
  );
  await page.reload();
  await page.getByRole('button', { name: 'Send echo', exact: true }).waitFor();
  assert.equal(await page.locator('.feedback .sr-only').innerText(), position);
  await page.getByText('Echoes 2', { exact: true }).waitFor();
  assert.deepEqual(await active(), checkpoint);
  await capture('resumed');
  return route.slice(2);
}
