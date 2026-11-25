import assert from 'node:assert/strict';

export async function checkCorridorWalls(page) {
  const pixels = await page.evaluate(async () => {
    const { drawCorridorWalls, wallFadeColors } =
      await import('/game/corridorWalls.ts');
    const { SonarVisuals } = await import('/game/SonarVisuals.ts');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    const styles = getComputedStyle(document.documentElement);
    const color = (name) => styles.getPropertyValue('--' + name).trim();
    const panel = color('panel');
    const temporary = wallFadeColors(panel, color('phosphor'));
    const remembered = wallFadeColors(color('imprint'), color('phosphor'));
    const visuals = new SonarVisuals(2, 2);
    const times = new Float64Array(visuals.walls.length).fill(Infinity);
    times[visuals.walls.findIndex((w) => w.id === 'H:0:1')] = 500;
    times[visuals.walls.findIndex((w) => w.id === 'H:0:0')] = 10000;
    const pulses = [
      {
        number: 1,
        startedAtMs: 0,
        origin: { x: 0, y: 0 },
        result: {
          reflectedSegments: [],
          wallArrivalData: ['H:0:1', 'H:1:1', 'V:1:1'].map((wallId) => ({
            wallId,
            distanceUnits: 0,
            arrivalStep: 0,
          })),
        },
      },
    ];
    const sample = (x, y) =>
      Array.from(ctx.getImageData(2 * x, 2 * y, 1, 1).data);
    const draw = (now) => {
      ctx.fillStyle = panel;
      ctx.fillRect(0, 0, 128, 128);
      visuals.update(pulses, now, false);
      drawCorridorWalls(
        ctx,
        visuals,
        times,
        now,
        10,
        40,
        panel,
        temporary,
        remembered
      );
    };
    draw(0);
    const lit = sample(30, 48),
      blank = sample(5, 5);
    const joined = sample(50, 48),
      centre = sample(50, 50),
      opposite = sample(30, 52);
    const unreached = sample(30, 8);
    draw(3000);
    return {
      blank,
      lit,
      joined,
      centre,
      opposite,
      unreached,
      expired: sample(70, 48),
      imprint: sample(30, 48),
    };
  });
  assert.notDeepEqual(pixels.lit, pixels.blank);
  assert.deepEqual(pixels.joined, pixels.lit);
  assert.deepEqual(pixels.opposite, pixels.lit);
  assert.deepEqual(pixels.centre, pixels.blank);
  assert.deepEqual(pixels.unreached, pixels.blank);
  assert.deepEqual(pixels.expired, pixels.blank);
  assert.ok(
    pixels.imprint[1] > pixels.blank[1] && pixels.imprint[1] < pixels.lit[1]
  );
}
