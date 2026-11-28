// Use an isolated local preview after its ranked attempt has ended.
import assert from 'node:assert/strict';

export async function checkPracticeDifficulty(page) {
  const picker = page.getByRole('combobox', { name: 'Practice difficulty' });
  for (const [difficulty, width] of [
    ['easy', 9],
    ['medium', 13],
    ['hard', 17],
  ]) {
    await page.getByRole('button', { name: 'Practice setup' }).click();
    await picker.selectOption(difficulty);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
      .click();
    await page.getByRole('button', { name: 'Start practice' }).click();
    await page.locator('canvas.board').waitFor();
    const read = async () =>
      (await (await page.request.get('/api/runs/active')).json()).run;
    const run = await read();
    assert.equal(run.challenge.maze.width, width);
    assert.equal(run.challenge.maze.difficulty, difficulty);
    assert.match(
      await page.locator('.game-header h1 + p').innerText(),
      new RegExp(difficulty, 'i')
    );
    await page.getByRole('button', { name: 'Send echo', exact: true }).click();
    await page.waitForFunction(async () => {
      const { run } = await (await fetch('/api/runs/active')).json();
      return run.firstActionAtMs !== undefined;
    });
    await page.reload();
    await page.getByRole('timer').waitFor();
    assert.equal((await read()).runId, run.runId);
    for (const [w, h] of [
      [320, 568],
      [360, 640],
      [390, 844],
      [568, 320],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction(() => {
        const board = document.querySelector('.board').getBoundingClientRect();
        const pad = document.querySelector('.dpad').getBoundingClientRect();
        return (
          board.width > 0 &&
          board.height === board.width &&
          pad.bottom <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth
        );
      });
    }
    await page
      .getByRole('button', { name: 'End attempt', exact: true })
      .click();
    await page.getByRole('button', { name: 'Practice setup' }).waitFor();
  }
}
