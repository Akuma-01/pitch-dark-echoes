import assert from 'node:assert/strict';

export async function checkMirrorPanel(page) {
  const samples = await page.evaluate(async () => {
    const { GameCanvas } = await import('/game/GameCanvas.ts');
    const { GameController } = await import('/game/GameController.ts');
    // Upper-right corner opens west and south. An eastbound echo turns south.
    const maze = {
      width: 2,
      height: 2,
      start: { x: 0, y: 0 },
      exit: { x: 0, y: 1 },
      challengeId: 'panel-fixture',
      generatorVersion: 1,
      cells: Uint8Array.of(13, 35, 13, 6),
    };
    let now = 0;
    const game = new GameController(maze, () => now);
    const canvas = document.createElement('canvas');
    canvas.style.cssText =
      'position:fixed;left:0;top:0;width:240px;height:240px';
    document.body.append(canvas);
    const renderer = new GameCanvas(canvas, maze);
    const ctx = canvas.getContext('2d');
    function sample(time) {
      now = time;
      game.advance(now);
      renderer.draw(game.getSnapshot(), now, true);
      const margin = canvas.width * 0.045,
        cell = (canvas.width - 2 * margin) / 2;
      return Array.from(
        ctx.getImageData(
          Math.floor(margin + (1 + 13 / 16) * cell),
          Math.floor(margin + (3 / 16) * cell),
          1,
          1
        ).data
      );
    }
    try {
      const hidden = sample(0);
      game.sendEcho();
      const before = sample(119),
        lit = sample(120),
        remembered = sample(360);
      sample(3000);
      game.move('E');
      game.sendEcho();
      return { hidden, before, lit, remembered, fromMirror: sample(3200) };
    } finally {
      renderer.dispose();
      canvas.remove();
    }
  });
  assert.deepEqual(samples.hidden, samples.before);
  assert.notDeepEqual(samples.lit, samples.hidden);
  assert.notDeepEqual(samples.remembered, samples.hidden);
  assert.ok(samples.lit[0] > samples.remembered[0]);
  assert.deepEqual(samples.fromMirror, samples.remembered);
}
