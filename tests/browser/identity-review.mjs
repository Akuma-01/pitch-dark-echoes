// Produce an ignored contact sheet and full-page captures for owner review.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { checkUnlockedChamber } from './unlocked-chamber.mjs';
import { checkCheckpointRecovery } from './checkpoint-recovery.mjs';
import { checkCorridorWalls } from './corridor-walls.mjs';
import { checkMirrorPanel } from './mirror-panel.mjs';
import { checkRunCountdown } from './run-countdown.mjs';
import { checkCharacters } from './characters.mjs';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? 'playwright'
);
const server = await createServer({
  configFile: 'vite.local.config.ts',
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const output = '.cache/phase7/identity';
const states = [];
const page = await browser.newPage();
const failures = [];
page.on('pageerror', (error) => failures.push(error.message));
async function capture(name) {
  const files = [];
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of [
      [320, 568],
      ...(name === 'playing'
        ? [
            [360, 640],
            [390, 844],
            [568, 320],
          ]
        : []),
      [375, 667],
      [430, 932],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo(0, 0));
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        ),
        name + ' overflows ' + width
      );
      if (!['ranked-lobby', 'chamber-unlocked-lobby'].includes(name)) {
        const bodyHeight = await page.evaluate(
          () => document.documentElement.scrollHeight
        );
        assert.ok(
          bodyHeight <= height,
          `${name} at ${width}×${height} is ${bodyHeight}px tall`
        );
      } else {
        const cta = await page
          .getByRole('button', { name: 'Find them' })
          .boundingBox();
        assert.ok(
          cta && cta.y + cta.height <= height,
          `${name} primary CTA below fold at ${width}×${height}`
        );
      }
      const dialog = page.locator('dialog[open]');
      if (await dialog.count()) {
        assert.ok(
          await dialog.evaluate(
            (el) =>
              el.scrollHeight <= el.clientHeight &&
              el.scrollWidth <= el.clientWidth
          ),
          name + ' dialog overflows at ' + width
        );
      }
      const targets = await page
        .locator('button:visible,summary:visible')
        .evaluateAll((els) =>
          els
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width < 44 || r.height < 44;
            })
            .map((el) => el.textContent)
        );
      assert.deepEqual(targets, [], name + ' small controls at ' + width);
      const file = name + '-' + scheme + '-' + width + '.png';
      files.push(file);
      await page.screenshot({ path: output + '/' + file, fullPage: true });
    }
  }
  states.push({ name, files });
}
try {
  await mkdir(output, { recursive: true });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  // Hold bootstrap while the document loads, then simulate a transport failure.
  let rejectBootstrap;
  const waitForFailure = new Promise((resolve) => (rejectBootstrap = resolve));
  await page.route('**/api/bootstrap', async (route) => {
    await waitForFailure;
    await route.abort();
  });
  await page.goto(url + 'splash.html');
  await page.getByText('Finding the entrance…').waitFor();
  await capture('loading');
  rejectBootstrap();
  await page.getByRole('alert').waitFor();
  await capture('error');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page
    .getByText('Connection lost. Reconnect to load the entrance.')
    .waitFor();
  await capture('offline');
  await page.context().setOffline(false);
  await page.unroute('**/api/bootstrap');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('progressbar').waitFor();
  await checkCorridorWalls(page);
  await checkMirrorPanel(page);
  await checkCharacters(page);
  await capture('entry');
  await page.getByRole('button', { name: 'Enter the maze' }).focus();
  await page.keyboard.press('Enter');
  const start = page.getByRole('button', { name: 'Find them' });
  await start.waitFor();
  await page.getByRole('progressbar').waitFor();
  await capture('ranked-lobby');
  const picker = page.getByRole('button', { name: 'Characters', exact: true });
  await picker.click();
  const player = page.getByRole('group', { name: 'You', exact: true });
  const partner = page.getByRole('group', { name: 'Fictional partner' });
  assert.equal(
    await player
      .getByRole('button', { name: 'Neutral' })
      .getAttribute('aria-pressed'),
    'true'
  );
  assert.equal(
    await partner
      .getByRole('button', { name: 'Neutral' })
      .getAttribute('aria-pressed'),
    'true'
  );
  await player.getByRole('button', { name: 'Masculine' }).click();
  await partner.getByRole('button', { name: 'Feminine' }).click();
  await page.reload();
  await picker.click();
  assert.equal(
    await player
      .getByRole('button', { name: 'Masculine' })
      .getAttribute('aria-pressed'),
    'true'
  );
  assert.equal(
    await partner
      .getByRole('button', { name: 'Feminine' })
      .getAttribute('aria-pressed'),
    'true'
  );
  await page.keyboard.press('Escape');
  await start.click();
  const settings = page.getByRole('button', { name: 'Settings', exact: true });
  await settings.click();
  await page.getByRole('dialog', { name: 'Settings' }).waitFor();
  const mute = page.getByRole('button', { name: 'Mute sound' });
  await mute.focus();
  await page.keyboard.press('Space');
  assert.equal(await mute.getAttribute('aria-pressed'), 'true');
  assert.equal(
    await mute.evaluate((el) => getComputedStyle(el).textDecorationLine),
    'underline'
  );
  await page.keyboard.press('Escape');
  assert.ok(await settings.evaluate((el) => el === document.activeElement));
  await page.getByRole('button', { name: 'End attempt' }).click();
  await page.getByRole('dialog').waitFor();
  await capture('confirmation');
  await page.keyboard.press('Escape');
  const ring = page.locator('.combined-ring');
  await ring.click();
  await page.waitForTimeout(350);
  await ring.click();
  await page.waitForTimeout(3000);
  await capture('playing');
  const signal = page.getByRole('button', {
    name: 'Community Echo',
    exact: true,
  });
  await signal.click();
  await page.getByRole('dialog').getByRole('progressbar').waitFor();
  await capture('community-echo');
  await page.keyboard.press('Escape');
  assert.ok(await signal.evaluate((el) => el === document.activeElement));
  const remaining = await checkCheckpointRecovery(page, url, capture);
  let firstSubmission;
  await page.route(
    '**/api/runs/submit',
    (route) => {
      firstSubmission = route.request().postDataJSON();
      return route.abort();
    },
    { times: 1 }
  );
  await page.locator('main.game').focus();
  for (const key of remaining) {
    await page.keyboard.press(key);
    await page.waitForTimeout(170);
  }
  const verify = page.getByRole('button', { name: 'Retry verification' });
  await verify.waitFor();
  await capture('verification-retry');
  const retryRequest = page.waitForRequest('**/api/runs/submit');
  await verify.click();
  assert.deepEqual((await retryRequest).postDataJSON(), firstSubmission);
  await page.locator('.community-panel canvas').waitFor();
  await page.locator('.reunion.arriving').waitFor();
  await capture('verified');
  await page.reload();
  await page.locator('.reunion').waitFor();
  assert.equal(await page.locator('.reunion.arriving').count(), 0);
  await page.getByRole('button', { name: 'Compare runs', exact: true }).click();
  await page.getByRole('meter').waitFor();
  await capture('comparison');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  await echo.waitFor();
  await capture('practice');
  await page.getByRole('button', { name: 'End attempt' }).click();
  await page.getByRole('heading', { name: 'Attempt ended' }).waitFor();
  await capture('unfinished');
  await checkUnlockedChamber(server, page, url, capture);
  await checkRunCountdown(server, page, url, capture);
  assert.deepEqual(failures, []);
  const sections = states.map(
    ({ name, files }) =>
      '<section><h2>' +
      name +
      '</h2><div>' +
      files
        .map(
          (file) =>
            '<a href="' +
            file +
            '"><img loading="lazy" src="' +
            file +
            '" alt="' +
            file +
            '"><br>' +
            file +
            '</a>'
        )
        .join('') +
      '</div></section>'
  );
  await writeFile(
    output + '/index.html',
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Pitch Dark — local review</title><style>body{font:16px system-ui;margin:2rem}section div{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:1rem}img{width:100%;max-height:180px;object-fit:contain;object-position:top left}a{overflow-wrap:anywhere}</style><h1>Local Chromium identity review</h1><p>Light and dark host preferences at 320, 375, 430 and 1280 CSS pixels, with additional gameplay captures at 360×640, 390×844 and 568×320. Chamber captures use ranked runs verified in an isolated test store. Select a capture for its full size.</p>' +
      sections.join('') +
      '</html>'
  );
  console.log(
    states.length +
      ' states, ' +
      states.reduce((total, state) => total + state.files.length, 0) +
      ' captures passed. Review ' +
      output +
      '/index.html'
  );
} finally {
  await browser.close();
  await server.close();
}
