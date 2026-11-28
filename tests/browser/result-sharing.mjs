import assert from 'node:assert/strict';

export async function checkResultSharing(page, url) {
  const { run } = await (
    await page.request.get(url + 'api/runs/active')
  ).json();
  const { sonarPulses, collisions, effectiveEchoCost, completionTimeMs } =
    run.result;
  const seconds = Math.ceil(completionTimeMs / 1000);
  const duration = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  const difficulty = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[
    run.challenge.challenge.difficulty
  ];
  const expected = `Pitch Dark: Echoes — The Search
${run.challenge.challenge.utcDate} UTC · Ranked${difficulty ? ' · ' + difficulty : ''}
I found my fictional soulmate in ${duration} using ${sonarPulses} ${sonarPulses === 1 ? 'echo' : 'echoes'}.
Echo cost: ${effectiveEchoCost} · Collisions: ${collisions}`;
  await page.setViewportSize({ width: 320, height: 568 });
  const practice = await page
    .getByRole('button', { name: 'Start practice' })
    .boundingBox();
  assert.ok(practice.y + practice.height <= 568);
  await page.getByText('First verified finish for this challenge.').waitFor();
  assert.equal(
    await page.getByRole('heading', { name: 'Top five' }).isVisible(),
    false
  );
  await page.getByRole('button', { name: 'Compare runs', exact: true }).click();
  await page.getByRole('heading', { name: 'Top five' }).waitFor();
  assert.equal(await page.getByText(/matched or beat/).count(), 0);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const button = page.getByRole('button', { name: 'Copy result' });
  await button.click();
  await page.getByText('Result copied.').waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    expected
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      },
    })
  );
  await button.click();
  const fallback = page.getByRole('textbox', { name: /Select and copy/ });
  await fallback.waitFor();
  assert.equal(await fallback.inputValue(), expected);
  await page.keyboard.press('Escape');
  assert.ok(await button.evaluate((el) => el === document.activeElement));
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
  );
  await button.click();
  await fallback.waitFor();
  assert.ok(
    await fallback.evaluate(
      (el) =>
        document.activeElement === el &&
        el.selectionEnd - el.selectionStart === el.value.length
    )
  );
  const documentBounds = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    viewportWidth: innerWidth,
    viewportHeight: innerHeight,
    sections: Array.from(document.querySelectorAll('main > *')).map((el) => [
      el.className || el.tagName,
      el.getBoundingClientRect().height,
    ]),
  }));
  assert.ok(
    documentBounds.width <= documentBounds.viewportWidth &&
      documentBounds.height <= documentBounds.viewportHeight,
    JSON.stringify(documentBounds)
  );
  console.log(
    '320 px result, comparisons, clipboard and manual copy passed; practice button bottom',
    practice.y + practice.height
  );
}
