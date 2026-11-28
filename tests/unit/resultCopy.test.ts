import { expect, it } from 'vitest';
import { copy } from '../../src/shared/copy';

const result = {
  userId: 'private-user',
  challengeId: '2026-11-22:v1',
  sonarPulses: 4,
  collisions: 2,
  effectiveEchoCost: 5,
  completionTimeMs: 83100,
  completedAtMs: 0,
  walkedCellIds: ['C:1:1'],
  imprintedWallIds: ['H:2:3'],
};

it.each(['ranked', 'practice'] as const)(
  'shares a spoiler-free %s finish with the saved date, including historical results',
  (mode) => {
    const label = mode === 'ranked' ? 'Ranked' : 'Unranked practice';
    expect(copy.shareResult(result, mode)).toBe(
      `Pitch Dark: Echoes — The Search\n2026-11-22 UTC · ${label}\nI found my fictional soulmate in 01:24 using 4 echoes.\nEcho cost: 5 · Collisions: 2`
    );
    expect(
      copy.shareResult(
        {
          ...result,
          challengeId: '2026-11-28:v2',
          difficulty: 'hard',
          sonarPulses: 1,
          effectiveEchoCost: 2,
        },
        mode
      )
    ).toBe(
      `Pitch Dark: Echoes — The Search\n2026-11-28 UTC · ${label} · Hard\nI found my fictional soulmate in 01:24 using 1 echo.\nEcho cost: 2 · Collisions: 2`
    );
  }
);

it('varies the outcome across runs and keeps it stable on reload', () => {
  for (const line of [copy.victoryLine, copy.timeoutLine]) {
    const ids = ['run-a', 'run-b', 'run-c', 'run-d', 'run-e'];
    const messages = ids.map(line);
    expect(new Set(messages).size).toBe(5);
    expect(ids.map(line)).toEqual(messages);
  }
});
