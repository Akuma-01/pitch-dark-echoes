import { describe, expect, it, vi, afterEach } from 'vitest';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { RunClock } from '../../src/client/game/RunClock';
import { RunSession } from '../../src/client/game/RunSession';
import { fixture, winning } from '../helpers/runFixture';

const duration = gameConfig.run.challengeDurationMs;
const first = (runId: string) => ({
  runId,
  sequence: 1,
  batchId: 'first',
  actions: [{ type: 'sonar' as const }],
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('five-minute daily rules', () => {
  it('arms only with a single first action and preserves the deadline through retry and reload', async () => {
    const f = fixture(3);
    const run = await f.service.start('a', 'ranked', 'r');
    f.advance(duration + 1000);
    await expect(f.service.submit('a', run.runId, winning)).rejects.toThrow(
      'First action'
    );
    await expect(
      f.service.sync('a', { ...first(run.runId), actions: winning })
    ).rejects.toThrow('separately');
    expect((await f.service.active('a')).run?.firstActionAtMs).toBeUndefined();
    const request = first(run.runId);
    f.redis.fault = 'exec-after';
    await expect(f.service.sync('a', request)).rejects.toThrow();
    const origin = f.now();
    f.advance(1000);
    const retry = await f.service.sync('a', request);
    expect(retry.firstActionAtMs).toBe(origin);
    expect(retry.expiresAtMs).toBe(origin + duration);
    expect((await f.service.active('a')).run).toEqual(retry);
    await expect(
      f.service.submit('a', run.runId, winning)
    ).resolves.toMatchObject({ status: 'rejected' });
  });

  it('scores from first input and preserves a win observed before expiry', async () => {
    const f = fixture(3);
    const run = await f.service.start('a', 'ranked', 'r');
    f.advance(10000);
    await f.service.sync('a', first(run.runId));
    f.advance(duration - 1);
    expect((await f.service.timeout('a', run.runId, winning)).status).toBe(
      'active'
    );
    const won = await f.service.submit('a', run.runId, winning);
    expect(won.result?.completionTimeMs).toBe(duration - 1);
    f.advance(1);
    expect(await f.service.timeout('a', run.runId, winning)).toEqual(won);
  });

  it('expires exactly at the boundary, restores saved stats, and offers practice with a fresh clock', async () => {
    const f = fixture(3);
    const run = await f.service.start('a', 'ranked', 'r');
    await f.service.sync('a', first(run.runId));
    f.advance(duration);
    expect((await f.service.active('a')).rankedAvailable).toBe(false);
    await expect(
      f.service.timeout('other', run.runId, winning)
    ).rejects.toThrow('not found');
    const expired = await f.service.submit('a', run.runId, winning);
    expect(expired.status).toBe('expired');
    expect(expired.result).toBeUndefined();
    expect(expired.actions).toEqual(winning);
    expect(await f.service.timeout('a', run.runId, [])).toEqual(expired);
    expect((await f.service.active('a')).run).toEqual(expired);
    await expect(f.service.start('a', 'ranked', 'again')).rejects.toThrow(
      'used'
    );
    const practice = await f.service.start('a', 'practice', 'p');
    expect(practice.firstActionAtMs).toBeUndefined();
    expect(practice.runId).not.toBe(run.runId);
  });

  it('checkpoints a first collision, freezes input until confirmation, and blocks input after sleep', async () => {
    const f = fixture(3);
    const run = await f.service.start('a', 'ranked', 'r');
    const clock = new RunClock();
    clock.synchronize(f.now());
    const now = vi.spyOn(Date, 'now');
    const requests = vi.fn(async (_url: string, init: RequestInit) => {
      const next = await f.service.sync('a', JSON.parse(init.body as string));
      return new Response(JSON.stringify(next), {
        headers: { 'X-Run-Time': String(f.now()) },
      });
    });
    vi.stubGlobal('fetch', requests);
    const session = new RunSession(run, vi.fn(), vi.fn(), clock);
    const wall = { type: 'move', direction: 'N' } as const;
    expect(session.canRecord(wall)).toBe(true);
    session.record(wall);
    expect(session.canRecord(wall)).toBe(false);
    await session.flush();
    expect(requests).toHaveBeenCalledTimes(1);
    expect(session.run.firstActionAtMs).toBe(f.now());
    expect(session.canRecord(wall)).toBe(true);
    now.mockReturnValue(Date.now() + duration + 100);
    expect(session.remainingMs()).toBe(0);
    expect(session.canRecord({ type: 'sonar' })).toBe(false);
  });
});
