// Invoke with a Playwright Page on a fresh local preview installation.
import assert from 'node:assert/strict';
import { checkPracticeReplay } from './difficulty.mjs';

export async function checkRankedControls(page) {
  await page.goto('/game.html');
  await page.getByRole('button', { name: 'Find them' }).click();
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
    const ringBox = await page.locator('.combined-ring').boundingBox();
    assert.ok(board && ringBox);
    assert.equal(board.width, board.height);
    assert.ok(ringBox.y + ringBox.height <= viewport.height);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    const essentials = page.locator(
      '.game-header, .legend, .game-counters, .board, .feedback, .combined-ring, .dock-mute-button, .community-echo-btn'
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
    assert.ok(ringBox.width >= 130 && ringBox.height >= 130);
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
  const ring = page.locator('.combined-ring');
  const bounds = await ring.boundingBox();
  const center = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  const northPoint = {
    x: center.x,
    y: bounds.y + 10,
  };
  const touch = await page.context().newCDPSession(page);
  try {
    // Quick tap triggers echo.
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...center, id: 1 }],
    });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [{ ...center, id: 1 }],
    });
    await page.getByText('Echoes 1', { exact: true }).waitFor();
    for (const end of ['touchCancel', 'touchEnd']) {
      const before = await attempts();
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...center, id: 1 }],
      });
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...northPoint, id: 1 }],
      });
      await page.waitForFunction(
        ({ id, before }) => {
          const state = JSON.parse(
            localStorage.getItem('pitch-dark:run:' + id)
          );
          const count = (state?.actions ?? []).reduce(
            (n, a) => n + a.steps,
            0
          );
          return count >= before + 2;
        },
        { id: run.runId, before }
      );
      const heldUi = await ring.evaluate((el) => {
        const thumb = el.querySelector('.combined-thumb');
        const br = el.getBoundingClientRect();
        const tr = thumb.getBoundingClientRect();
        return {
          phase: el.getAttribute('data-phase'),
          dragging: el.classList.contains('dragging'),
          northActive: Boolean(
            el.querySelector('.combined-chevron.north.active')
          ),
          thumbDy: tr.top + tr.height / 2 - (br.top + br.height / 2),
        };
      });
      assert.equal(heldUi.phase, 'dragging');
      assert.equal(heldUi.dragging, true);
      assert.equal(heldUi.northActive, true);
      assert.ok(heldUi.thumbDy < -14, 'combined thumb stays displaced while held');
      await touch.send('Input.dispatchTouchEvent', {
        type: end,
        touchPoints: [{ ...northPoint, id: 1 }],
      });
      const releasedUi = await ring.evaluate((el) => ({
        phase: el.getAttribute('data-phase'),
        dragging: el.classList.contains('dragging'),
      }));
      assert.equal(releasedUi.phase, 'idle');
      assert.equal(releasedUi.dragging, false);
      const stopped = await attempts();
      await page.waitForTimeout(350);
      assert.equal(await attempts(), stopped, end);
      assert.deepEqual(await ring.boundingBox(), bounds);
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
    await checkPracticeReplay(page, run);
    console.log('Ranked controls and daily practice replay checks passed.');
  } finally {
    await browser.close();
  }
}
