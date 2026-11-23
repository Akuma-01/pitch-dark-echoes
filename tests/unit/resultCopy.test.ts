import { expect, it } from 'vitest';
import { copy } from '../../src/shared/copy';
it.each(['ranked', 'practice'] as const)(
  'formats a spoiler-free %s escape with its pinned challenge date',
  (mode) => {
    expect(copy.shareResult('2026-11-22', mode, 4, 2, 5, 83100)).toBe(
      `Pitch Dark: Echoes — 2026-11-22 UTC\n${mode === 'ranked' ? 'Ranked' : 'Practice'} escape\nEchoes: 4 · Collisions: 2\nEcho cost: 5 · Time: 01:24`
    );
  }
);
