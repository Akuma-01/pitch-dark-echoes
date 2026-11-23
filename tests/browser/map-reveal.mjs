// Uses the in-memory local server so each scenario has its own ranked attempt.
import { checkResultSharing } from './result-sharing.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

function keysToExit({ start, exit, cells, width }) {
  const goal = exit.y * width + exit.x,
    queue = [[start.y * width + start.x, []]],
    seen = new Set();
  for (const [cell, keys] of queue) {
    if (cell === goal) return keys;
    if (seen.has(cell)) continue;
    seen.add(cell);
    for (const [wall, offset, key] of [
      [1, -width, 'ArrowUp'],
      [2, 1, 'ArrowRight'],
      [4, width, 'ArrowDown'],
      [8, -1, 'ArrowLeft'],
    ]) {
      if (!(cells[cell] & wall)) queue.push([cell + offset, [...keys, key]]);
    }
  }
  throw Error('Unreachable test maze exit');
}

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? 'playwright'
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const scenario of ['normal', 'system reduce', 'player reduce']) {
    const server = await createServer({
      configFile: 'vite.local.config.ts',
      server: { host: '127.0.0.1', port: 0 },
      logLevel: 'error',
    });
    const page = await browser.newPage({
      viewport: { width: 375, height: 667 },
      reducedMotion: scenario === 'system reduce' ? 'reduce' : 'no-preference',
    });
    try {
      await server.listen();
      const url = server.resolvedUrls.local[0];
      await page.addInitScript(() => {
        window.mapFades = [];
        document.addEventListener('animationstart', (event) => {
          if (event.animationName === 'map-unlock')
            window.mapFades.push(
              getComputedStyle(event.target).animationDuration
            );
        });
      });
      if (scenario === 'player reduce')
        await page.addInitScript(() => {
          Storage.prototype.setItem = () => {
            throw Error('Storage blocked for test');
          };
        });
      if (scenario === 'normal') {
        const preview = await (
          await page.request.get(url + 'api/community/preview')
        ).json();
        await page.goto(url + 'splash.html');
        await page
          .getByText('Daily echoes · ' + preview.today + ' UTC', {
            exact: true,
          })
          .waitFor();
        await page.getByRole('button', { name: 'Enter the maze' }).click();
        await page
          .getByText('Daily echoes · ' + preview.today + ' UTC', {
            exact: true,
          })
          .waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Copy result' }).count(),
          0
        );
      } else await page.goto(url + 'game.html');
      await page.getByRole('button', { name: 'Start ranked attempt' }).click();
      await page
        .getByRole('button', { name: 'Send echo', exact: true })
        .waitFor();
      if (scenario === 'player reduce')
        await page.getByRole('button', { name: 'Reduce motion' }).click();
      const { run } = await (
        await page.request.get(url + 'api/runs/active')
      ).json();
      await page
        .getByRole('button', { name: 'Send echo', exact: true })
        .click();
      await page.locator('main.game').focus();
      await page.waitForTimeout(800);
      for (const key of keysToExit(run.challenge.maze)) {
        await page.keyboard.press(key);
        await page.waitForTimeout(170);
      }
      const canvas = page.locator('.community-panel canvas');
      await canvas.waitFor();
      const expected = scenario === 'normal' ? ['0.24s'] : [];
      async function checkVisible(events) {
        await page.waitForTimeout(300);
        assert.deepEqual(await page.evaluate(() => window.mapFades), events);
        assert.equal(
          await canvas.evaluate((el) => getComputedStyle(el).opacity),
          '1'
        );
      }
      await checkVisible(expected);
      await page.getByRole('button', { name: 'Today', exact: true }).click();
      await canvas.waitFor();
      await checkVisible(expected);
      await page.reload();
      await canvas.waitFor();
      await checkVisible([]);
      if (scenario === 'normal') await checkResultSharing(page, url);
      console.log(scenario + ' passed');
    } finally {
      await page.close();
      await server.close();
    }
  }
} finally {
  await browser.close();
}
