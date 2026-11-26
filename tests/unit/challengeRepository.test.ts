import { describe, expect, it } from 'vitest';
import { layoutHash } from '../../src/server/challenge/generateChallenge';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
import {
  getDailyChallenge,
  type ChallengeStore,
} from '../../src/server/challenge/challengeRepository';

function memoryStore() {
  const records = new Map<string, string>();
  const store: ChallengeStore = {
    async hGet(k, f) {
      return records.get(k + f);
    },
    async hSetNX(k, f, v) {
      if (records.has(k + f)) return 0;
      records.set(k + f, v);
      return 1;
    },
  };
  return { records, store };
}
const now = new Date('2026-11-18T12:00:00Z');
const secret = async () => 'test-only-publication-key';
describe('immutable daily publication', () => {
  it.each([undefined, 2] as const)(
    'keeps a pre-upgrade record (rules %s) intact and publishes the next day with rules v3',
    async (oldRules) => {
      const { store, records } = memoryStore();
      const day = await getDailyChallenge(store, secret, now);
      const { rulesVersion, ...originalMaze } = day.maze;
      const legacyMaze = oldRules
        ? { ...originalMaze, rulesVersion: oldRules }
        : originalMaze;
      expect(rulesVersion).toBe(3);
      const legacy = {
        challenge: {
          ...day.challenge,
          layoutHash: layoutHash(decodeMaze(legacyMaze)),
        },
        maze: legacyMaze,
      };
      const key = [...records.keys()][0]!;
      records.set(key, JSON.stringify({ ...day, maze: legacyMaze }));
      await expect(getDailyChallenge(store, secret, now)).rejects.toThrow(
        'integrity'
      );
      const original = JSON.stringify(legacy);
      records.set(key, original);
      expect(await getDailyChallenge(store, secret, now)).toEqual(legacy);
      expect(records.get(key)).toBe(original);
      const next = await getDailyChallenge(
        store,
        secret,
        new Date('2026-11-19T00:00:00Z')
      );
      expect(next.maze.rulesVersion).toBe(3);
      expect(records.size).toBe(2);
    }
  );
  it('is identical across independent installation stores', async () => {
    expect(await getDailyChallenge(memoryStore().store, secret, now)).toEqual(
      await getDailyChallenge(memoryStore().store, secret, now)
    );
  });
  it('publishes one winner under concurrent requests even with different candidate secrets', async () => {
    const { store, records } = memoryStore();
    const [a, b] = await Promise.all([
      getDailyChallenge(store, secret, now),
      getDailyChallenge(store, async () => 'changed', now),
    ]);
    expect(a).toEqual(b);
    expect(records.size).toBe(1);
    expect(
      await getDailyChallenge(
        store,
        async () => {
          throw Error('settings unavailable');
        },
        now
      )
    ).toEqual(a);
  });
  it('recovers a committed write after a lost acknowledgement without replacing the layout', async () => {
    const { store, records } = memoryStore();
    let lose = true;
    const faulty: ChallengeStore = {
      ...store,
      async hSetNX(k, f, v) {
        const n = await store.hSetNX(k, f, v);
        if (lose) {
          lose = false;
          throw Error('lost reply');
        }
        return n;
      },
    };
    await expect(getDailyChallenge(faulty, secret, now)).rejects.toThrow(
      'lost reply'
    );
    const saved = [...records.values()][0]!;
    expect(await getDailyChallenge(faulty, async () => 'new-key', now)).toEqual(
      JSON.parse(saved)
    );
  });
  it('does not publish after missing secret, retries pre-write failures and pins by UTC day', async () => {
    const { store, records } = memoryStore();
    await expect(
      getDailyChallenge(store, async () => undefined, now)
    ).rejects.toThrow('MAZE_SEED_SECRET');
    expect(records.size).toBe(0);
    await expect(
      getDailyChallenge(
        {
          ...store,
          async hSetNX() {
            throw Error('write unavailable');
          },
        },
        secret,
        now
      )
    ).rejects.toThrow();
    expect(records.size).toBe(0);
    const a = await getDailyChallenge(
      store,
      secret,
      new Date('2026-11-18T23:59:59.999Z')
    );
    const b = await getDailyChallenge(
      store,
      secret,
      new Date('2026-11-19T00:00:00Z')
    );
    expect(a.challenge.id).not.toBe(b.challenge.id);
    expect(records.size).toBe(2);
  });
  it('fails closed on corrupted published data without regeneration', async () => {
    const { store, records } = memoryStore();
    const original = await getDailyChallenge(store, secret, now);
    const key = [...records.keys()][0]!;
    records.set(
      key,
      JSON.stringify({
        ...original,
        challenge: { ...original.challenge, layoutHash: 'bad' },
      })
    );
    await expect(getDailyChallenge(store, secret, now)).rejects.toThrow(
      'integrity'
    );
    expect(records.get(key)).toContain('bad');
  });
});
