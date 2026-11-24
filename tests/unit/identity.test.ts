import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { drawMap } from '../../src/client/community/mapLayer';
import { auditCopy } from '../../tools/local/auditCopy';

const css = readFileSync('src/client/styles/tokens.css', 'utf8');
function rgb(token: string) {
  const hex = css.match(
    new RegExp('--' + token + ':\\s*#([a-f0-9]{6});', 'i')
  )?.[1];
  if (!hex) throw Error('Missing colour token: ' + token);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
function luminance(channels: number[]) {
  const [r, g, b] = channels.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  );
  return r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
}
function contrast(a: number[], b: number[]) {
  const hi = luminance(a),
    lo = luminance(b);
  return (Math.max(hi, lo) + 0.05) / (Math.min(hi, lo) + 0.05);
}
function blend(fg: number[], bg: number[], alpha: number) {
  return fg.map((v, i) => v * alpha + bg[i]! * (1 - alpha));
}
it('keeps shipped text, marks, controls and borders distinct from their surfaces', () => {
  for (const bg of ['ink', 'panel']) {
    for (const fg of ['text', 'muted', 'phosphor', 'amber', 'community'])
      expect(
        contrast(rgb(fg), rgb(bg)),
        fg + ' on ' + bg
      ).toBeGreaterThanOrEqual(4.5);
    for (const fg of ['imprint', 'mirror'])
      expect(
        contrast(rgb(fg), rgb(bg)),
        fg + ' on ' + bg
      ).toBeGreaterThanOrEqual(3);
  }
  // Primary/focused button text uses the inverse of these same pairs.
  expect(contrast(rgb('ink'), rgb('text'))).toBeGreaterThanOrEqual(4.5);
});
it('keeps the faintest permanent map wall visible over the busiest cell', () => {
  let background = rgb('ink');
  const ctx = {
    globalAlpha: 1,
    strokeStyle: '',
    fillRect() {
      background = blend(rgb('community'), background, this.globalAlpha);
    },
    stroke() {
      expect(
        contrast(
          blend(rgb(this.strokeStyle), background, this.globalAlpha),
          background
        )
      ).toBeGreaterThanOrEqual(3);
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
  };
  drawMap(
    ctx as unknown as CanvasRenderingContext2D,
    {
      date: '2026-11-23',
      fallback: false,
      width: 2,
      height: 2,
      walls: { 'H:0:0': 1, 'V:0:0': 1, 'V:1:0': 10000 },
      ownWalls: ['V:0:0'],
      cells: { 'C:0:0': 10000 },
      updatedAtMs: 0,
    },
    256,
    { community: 'community', personal: 'phosphor' }
  );
});
it('checks shipped copy, including formatted messages, while allowing comments and ordinary punctuation', () => {
  auditCopy(readFileSync('src/shared/copy.ts', 'utf8'));
  auditCopy('// TODO internal\nconst title="You’re out."');
  for (const text of ['Welcome', 'Lorem', 'TODO', 'Done!!', '🔊', '🇮🇳', '1️⃣'])
    expect(() =>
      auditCopy('const format=(n:number)=>`Result ${n}: ' + text + '`')
    ).toThrow('disallowed UI copy');
});
