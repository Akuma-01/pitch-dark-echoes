// Invoke with a Playwright Page on a fresh local preview installation.
import assert from 'node:assert/strict';

export async function checkRankedControls(page) {
  await page.goto('/game.html');
  await page.getByRole('button', { name: 'Start ranked attempt' }).click();
  const end = page.getByRole('button', { name: 'End attempt', exact: true });
  const dialog = page.getByRole('dialog');
  let abandonRequests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/runs/abandon')
      abandonRequests++;
  });
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 430, height: 932 },
    { width: 667, height: 375 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    const board = await page.locator('canvas.board').boundingBox();
    const pad = await page.locator('.dpad').boundingBox();
    assert.ok(board && pad);
    assert.equal(board.width, board.height);
    assert.ok(pad.y + pad.height <= viewport.height);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    if (viewport.width === 320) assert.ok(board.width >= 250);
    const north = await page
      .getByRole('button', { name: 'Move north' })
      .boundingBox();
    assert.ok(north.width >= 48 && north.height >= 48);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  for (const cancel of ['Escape', 'Keep playing']) {
    await end.click();
    const keep = dialog.getByRole('button', { name: 'Keep playing' });
    assert.ok(await keep.evaluate((el) => el === document.activeElement));
    await page.keyboard.press('ArrowUp');
    if (cancel === 'Escape') await page.keyboard.press('Escape');
    else await keep.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(abandonRequests, 0);
    assert.ok(await end.evaluate((el) => el === document.activeElement));
    assert.ok(
      await page
        .getByText('Send an echo to see the walls.', { exact: false })
        .isVisible()
    );
  }
}

// Run against a fresh dev:local server. Playwright can come from external QA tooling.
if (import.meta.main) {
  const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ?? 'playwright'
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({
      baseURL: 'http://127.0.0.1:' + (process.env.PREVIEW_PORT ?? 5173),
      hasTouch: true,
    });
    await checkRankedControls(page);
    await page
      .getByRole('button', { name: 'End attempt', exact: true })
      .click();
    const confirm = page
      .getByRole('dialog')
      .getByRole('button', { name: 'End attempt', exact: true });
    await page.route(
      '**/api/runs/abandon',
      (route) => route.fulfill({ status: 503, body: '{}' }),
      { times: 1 }
    );
    await confirm.click();
    await page.getByRole('dialog').getByRole('alert').waitFor();
    await confirm.click();
    await page.getByRole('button', { name: 'Start practice' }).waitFor();
    const { run } = await (await page.request.get('/api/runs/active')).json();
    assert.equal(run.status, 'rejected');
    console.log('Ranked control checks passed.');
  } finally {
    await browser.close();
  }
}
