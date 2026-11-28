// Invoke with a Playwright Page on a fresh local preview installation.
import assert from 'node:assert/strict';
import { checkPracticeDifficulty } from './difficulty.mjs';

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
    { width: 360, height: 640 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 568, height: 320 },
    { width: 667, height: 375 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => {
      const slot = document
        .querySelector('.board-area')
        ?.getBoundingClientRect();
      const board = document.querySelector('canvas.board');
      return (
        slot &&
        board &&
        board.getBoundingClientRect().width ===
          Math.min(slot.width, slot.height)
      );
    });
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
    const essentials = page.locator(
      '.game-header, .legend, .game-counters, .board, .feedback, .echo-button, .sonar-controls > button, .dpad button'
    );
    assert.ok(
      await essentials.evaluateAll((elements) =>
        elements.every((element) => {
          const r = element.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.y >= 0 &&
            r.x >= 0 &&
            r.bottom <= innerHeight &&
            r.right <= innerWidth
          );
        })
      ),
      JSON.stringify(viewport)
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
      await page.locator('.feedback [data-feedback="ready"]').isVisible()
    );
    assert.equal(await page.getByRole('timer').innerText(), '05:00');
  }
  // The start cell always has a north boundary. Each saved N is one checked collision.
  const { run } = await (await page.request.get('/api/runs/active')).json();
  const attempts = () =>
    page.evaluate((id) => {
      const saved = JSON.parse(localStorage.getItem('pitch-dark:run:' + id));
      return (saved?.actions ?? []).reduce(
        (count, action) => count + action.steps,
        0
      );
    }, run.runId);
  const north = page.getByRole('button', { name: 'Move north' });
  const bounds = await north.boundingBox();
  const point = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  const echo = page.getByRole('button', { name: 'Send echo', exact: true });
  const echoBeforeMovement = await echo.boundingBox();
  const touch = await page.context().newCDPSession(page);
  try {
    for (const end of ['touchCancel', 'slide-off']) {
      const before = await attempts();
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [point],
      });
      await page.waitForFunction(
        ({ id, before }) => {
          const state = JSON.parse(
            localStorage.getItem('pitch-dark:run:' + id)
          );
          return (state?.actions[0]?.steps ?? 0) >= before + 2;
        },
        { id: run.runId, before }
      );
      if (end === 'slide-off')
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: 1, y: 1 }],
        });
      else
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchCancel',
          touchPoints: [],
        });
      const stopped = await attempts();
      await page.waitForTimeout(350);
      if (end === 'slide-off')
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
      assert.equal(await attempts(), stopped, end);
      assert.deepEqual(
        await echo.boundingBox(),
        echoBeforeMovement,
        'status changes must keep the echo control under the thumb'
      );
      assert.deepEqual(await north.boundingBox(), bounds);
    }
  } finally {
    await touch.detach();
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
    await checkPracticeDifficulty(page);
    console.log('Ranked controls and practice difficulty checks passed.');
  } finally {
    await browser.close();
  }
}
