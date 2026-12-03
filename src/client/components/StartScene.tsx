import { useEffect, useRef } from 'react';
import {
  CharacterPainter,
  type Characters,
} from '../game/characters';

function drawDoubleWall(
  ctx: CanvasRenderingContext2D,
  points: readonly [number, number][],
  rimColor: string,
  panelColor: string,
  width: number
) {
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(points[0]![0], points[0]![1]);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i]![0], points[i]![1]);
    }
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = width;
  trace();
  ctx.stroke();

  ctx.strokeStyle = panelColor;
  ctx.lineWidth = width * 0.44;
  trace();
  ctx.stroke();
}

export function StartScene({
  characters,
  reducedMotion,
}: {
  characters: Characters;
  reducedMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const painter = new CharacterPainter();
    let frame = 0;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let ink = '#080f12';
    let panel = '#122126';
    let phosphor = '#75e3e1';
    let imprint = '#689e9a';
    let amber = '#f3c477';
    let mirror = '#b8cddf';

    const syncMetrics = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(240, rect.width || 320);
      height = Math.max(110, rect.height || 140);
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(width * ratio);
      const ph = Math.round(height * ratio);
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      const tokens = getComputedStyle(canvas);
      const readToken = (name: string, fallback: string) =>
        tokens.getPropertyValue(`--${name}`).trim() || fallback;
      ink = readToken('ink', ink);
      panel = readToken('panel', panel);
      phosphor = readToken('phosphor', phosphor);
      imprint = readToken('imprint', imprint);
      amber = readToken('amber', amber);
      mirror = readToken('mirror', mirror);
    };

    const drawFrame = (now: number) => {
      if (!width || !height) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      // Dark oscilloscope backdrop with subtle recessed border
      ctx.fillStyle = panel;
      ctx.fillRect(0, 0, width, height);

      // Subtle atmospheric corridor framing between left player and right partner
      const wallW = Math.max(3, Math.min(4.5, height * 0.032));
      const padX = width * 0.08;
      const topY = height * 0.16;
      const botY = height * 0.84;
      const midX = width * 0.5;
      const midY = height * 0.5;

      // Left corridor alcove around player
      drawDoubleWall(
        ctx,
        [
          [padX + width * 0.19, topY],
          [padX, topY],
          [padX, botY],
          [padX + width * 0.24, botY],
        ],
        imprint,
        panel,
        wallW
      );
      // Central broken labyrinth dividers
      drawDoubleWall(
        ctx,
        [
          [midX - width * 0.12, topY + height * 0.06],
          [midX - width * 0.12, midY - height * 0.02],
          [midX + width * 0.04, midY - height * 0.02],
        ],
        imprint,
        panel,
        wallW
      );
      drawDoubleWall(
        ctx,
        [
          [midX - width * 0.03, botY - height * 0.06],
          [midX + width * 0.12, botY - height * 0.06],
          [midX + width * 0.12, midY + height * 0.06],
        ],
        imprint,
        panel,
        wallW
      );
      // Right corridor alcove around partner
      drawDoubleWall(
        ctx,
        [
          [width - padX - width * 0.22, topY],
          [width - padX, topY],
          [width - padX, botY],
          [width - padX - width * 0.18, botY],
        ],
        imprint,
        panel,
        wallW
      );

      // Small angled mirror panel hint on the central turn
      ctx.save();
      ctx.translate(midX - width * 0.12, topY + height * 0.06);
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = phosphor;
      ctx.fillRect(-6, -1.6, 12, 3.2);
      ctx.fillStyle = mirror;
      ctx.fillRect(-4.5, -1.0, 9, 2.0);
      ctx.restore();

      const playerX = width * 0.2;
      const partnerX = width * 0.8;
      const charY = midY + height * 0.02;
      const scale = Math.max(2.1, Math.min(3.5, height * 0.024));

      // Concentric sonar pulses travelling through the corridor gap
      const maxSpan = width * 0.56;
      const cycleMs = 2600;
      const phase = reducedMotion ? 0.42 : (now % cycleMs) / cycleMs;
      ctx.save();
      ctx.beginPath();
      ctx.rect(padX * 0.6, topY * 0.6, width - padX * 1.2, botY - topY * 0.35);
      ctx.clip();
      for (let i = 0; i < 3; i++) {
        const t = reducedMotion ? 0.28 + i * 0.25 : (phase + i / 3) % 1;
        const radius = 14 + t * maxSpan;
        ctx.strokeStyle = phosphor;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = (1 - t) * 0.48;
        ctx.beginPath();
        ctx.arc(playerX, charY, radius, -0.58, 0.58);
        ctx.stroke();

        // Faint warm return ripple from partner
        if (i < 2) {
          const rt = (t + 0.35) % 1;
          ctx.strokeStyle = amber;
          ctx.globalAlpha = (1 - rt) * 0.28;
          ctx.beginPath();
          ctx.arc(partnerX, charY, 12 + rt * (maxSpan * 0.48), Math.PI - 0.5, Math.PI + 0.5);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      const breath = reducedMotion ? 0 : Math.sin((now * Math.PI) / 1500);
      const playerBlink = !reducedMotion && now % 3900 < 130;
      const partnerBlink = !reducedMotion && (now + 1800) % 4200 < 130;

      // Player Snoo (left, cyan illumination)
      painter.draw(
        ctx,
        playerX,
        charY,
        scale,
        phosphor,
        characters.player,
        false,
        0,
        breath,
        0.24,
        playerBlink,
        0
      );
      // Partner Snoo (right, amber illumination, waiting & waving)
      painter.draw(
        ctx,
        partnerX,
        charY,
        scale,
        amber,
        characters.partner,
        true,
        0,
        -breath,
        -0.24,
        partnerBlink,
        0
      );

      // Subtle vignette border matching instrument surface
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
    };

    const tick = (now: number) => {
      frame = 0;
      drawFrame(now);
      if (!reducedMotion && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    };

    const schedule = () => {
      if (reducedMotion) {
        drawFrame(0);
      } else if (!frame && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        schedule();
      }
    };

    syncMetrics();
    schedule();
    const observer = new ResizeObserver(() => {
      syncMetrics();
      if (reducedMotion) drawFrame(0);
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(frame);
    };
  }, [characters, reducedMotion]);

  return <canvas ref={canvasRef} className="start-scene" aria-hidden="true" />;
}
