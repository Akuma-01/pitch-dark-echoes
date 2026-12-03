import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameCanvas } from '../../src/client/game/GameCanvas';
import { GameController } from '../../src/client/game/GameController';
import { generateChallenge } from '../../src/server/challenge/generateChallenge';
import { generateReunionRound } from '../../src/server/reunion/reunionService';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';

function createCanvasHarness(size = 360) {
  let shadowBlurCount = 0;
  let drawImageCount = 0;
  const makeContext = () => ({
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get shadowBlur() {
      return 0;
    },
    set shadowBlur(value: number) {
      if (value > 0) shadowBlurCount++;
    },
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    rect() {},
    clip() {},
    arc() {},
    ellipse() {},
    quadraticCurveTo() {},
    strokeRect() {},
    moveTo() {},
    lineTo() {},
    fillRect() {},
    stroke() {},
    fill() {},
    drawImage() {
      drawImageCount++;
    },
  });

  const ctx = makeContext();
  const canvasEl = {
    width: size,
    height: size,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width: size, height: size }),
  } as unknown as HTMLCanvasElement;

  vi.stubGlobal('window', { devicePixelRatio: 3 });
  vi.stubGlobal('document', {
    createElement: () => ({
      width: size,
      height: size,
      getContext: () => makeContext(),
    }),
  });
  vi.stubGlobal('getComputedStyle', () => ({
    getPropertyValue: (name: string) =>
      ({
        '--panel': '#122126',
        '--phosphor': '#75E3E1',
        '--amber': '#F3C477',
        '--community': '#9AD8AD',
        '--imprint': '#689E9A',
        '--mirror': '#B8CDDF',
        '--text': '#E3F0EC',
        '--echo-ring-opacity': '0.45',
        '--echo-ring-width': '1.5',
      })[name] ?? '',
  }));
  vi.stubGlobal('Path2D', class Path2D {});

  return {
    canvasEl,
    stats: () => ({ shadowBlurCount, drawImageCount }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('rendering and locomotion performance optimization', () => {
  it('reuses mutable visual locomotion state with zero per-frame reference churn', () => {
    const maze = decodeMaze(
      generateChallenge('2027-02-01', 'perf-secret', 2).maze
    );
    let now = 0;
    const ctrl = new GameController(maze, () => now);
    const initialRef = ctrl.getVisualState();
    ctrl.holdMovement('joystick', 'S');
    for (let i = 0; i < 30; i++) {
      now += 16;
      ctrl.advance(now);
      expect(ctrl.getVisualState()).toBe(initialRef);
      expect(ctrl.getVisualState().position).toBe(initialRef.position);
    }
  });

  it('avoids shadowBlur, caps DPR at 2, and caches settled permanent imprints across all maze profiles', () => {
    const secret = 'perf-secret';
    const profiles = [
      {
        name: 'easy',
        maze: decodeMaze(generateChallenge('2027-02-05', secret, 2).maze),
        reunion: false,
      },
      {
        name: 'medium',
        maze: decodeMaze(generateChallenge('2027-02-03', secret, 2).maze),
        reunion: false,
      },
      {
        name: 'hard',
        maze: decodeMaze(generateChallenge('2027-02-01', secret, 2).maze),
        reunion: false,
      },
      {
        name: 'reunion',
        maze: decodeMaze(
          generateReunionRound('reunion:1', 1, 1000, secret).maze
        ),
        reunion: true,
      },
    ];

    for (const profile of profiles) {
      const { canvasEl, stats } = createCanvasHarness(360);
      let now = 0;
      const ctrl = new GameController(profile.maze, () => now, {
        stopAtExit: !profile.reunion,
      });
      const renderer = new GameCanvas(canvasEl, profile.maze, undefined, {
        hideExitPartner: profile.reunion,
      });
      // DPR=3 should be capped at 2 (360 * 2 = 720).
      expect(canvasEl.width).toBe(720);

      // Build permanent imprints (3 echoes), then let pulses expire so imprint cache blits.
      for (let e = 0; e < 3; e++) {
        ctrl.sendEcho();
        now += 350;
        ctrl.advance(now);
      }
      now += 10000;
      ctrl.advance(now);
      ctrl.holdMovement('joystick', 'E');

      const t0 = performance.now();
      for (let f = 0; f < 1800; f++) {
        now += 16;
        ctrl.advance(now);
        renderer.draw(ctrl.getSnapshot(), now, false, ctrl.getVisualState());
      }
      const elapsed = performance.now() - t0;

      const s = stats();
      expect(s.shadowBlurCount).toBe(0);
      expect(s.drawImageCount).toBe(1800);
      expect(elapsed).toBeLessThan(1500);
      renderer.dispose();
    }
  });
});
