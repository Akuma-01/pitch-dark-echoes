import assert from 'node:assert/strict';

// Fixed times let us compare character frames independently of Chromium's frame rate.
export async function checkCharacters(page) {
  const frames = await page.evaluate(async () => {
    const { GameCanvas } = await import('/game/GameCanvas.ts');
    const { GameController } = await import('/game/GameController.ts');
    const maze = {
      width: 2,
      height: 2,
      start: { x: 0, y: 0 },
      exit: { x: 1, y: 0 },
      cells: Uint8Array.of(13, 7, 15, 15),
      challengeId: 'characters',
      generatorVersion: 1,
    };
    const game = new GameController(maze, () => 0);
    const canvas = document.createElement('canvas');
    canvas.style.width = '180px';
    document.body.append(canvas);
    const renderer = new GameCanvas(canvas, maze);
    function frame(time, reduced) {
      renderer.draw(game.getSnapshot(), time, reduced);
      return canvas.toDataURL();
    }
    try {
      const calm = frame(0, true);
      const result = {
        staticIdle: frame(750, true) === calm,
        movingIdle: frame(750, false) !== calm,
      };
      game.move('E');
      const { step } = game.getSnapshot();
      const middle = frame(step.durationMs / 2, false);
      const arrived = frame(step.durationMs, true);
      return {
        ...result,
        walking: middle !== calm && middle !== arrived,
        staticArrival:
          frame(step.durationMs / 2, true) === arrived && arrived !== calm,
      };
    } finally {
      renderer.dispose();
      canvas.remove();
    }
  });
  assert.deepEqual(frames, {
    staticIdle: true,
    movingIdle: true,
    walking: true,
    staticArrival: true,
  });
}
