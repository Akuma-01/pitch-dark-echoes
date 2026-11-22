import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunSession } from '../../src/client/game/RunSession';
import { expand } from '../../src/shared/runs/actions';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { fixture } from '../helpers/runFixture';
afterEach(() => vi.unstubAllGlobals());
function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  return values;
}
describe('checkpoint client and reload recovery', () => {
  it('recovers an expired terminal run after a rejected submission', async () => {
    storage();
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(gameConfig.run.maxDurationMs);
    const terminal = (await f.service.active('a')).run!;
    const changed = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/active')
          ? new Response(
              JSON.stringify({ run: terminal, rankedAvailable: false })
            )
          : new Response('{}', { status: 409 })
      )
    );
    const session = new RunSession(run, changed, () => {});
    await session.submit();
    expect(changed).toHaveBeenCalledWith(terminal);
  });

  it('uploads only incremental batches and recovers the local tail with the original run ID', async () => {
    storage();
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(100000);
    const requests: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(init.body as string);
        requests.push(body);
        return new Response(JSON.stringify(await f.service.sync('a', body)));
      })
    );
    const session = new RunSession(
      run,
      () => {},
      () => {}
    );
    for (let i = 0; i < 50; i++)
      session.record({ type: 'move', direction: 'N' });
    await session.flush();
    session.record({ type: 'move', direction: 'N' });
    const saved = (await f.service.active('a')).run!;
    expect(expand(saved.actions)).toHaveLength(50);
    expect(requests).toHaveLength(1);
    const restored = new RunSession(
      saved,
      () => {},
      () => {}
    );
    expect(restored.run.runId).toBe(run.runId);
    expect(expand(restored.actions)).toHaveLength(51);
    await restored.flush(true);
    expect(requests).toHaveLength(2);
    expect(expand((requests[1] as { actions: unknown }).actions)).toHaveLength(
      1
    );
  });
  it('retries a lost acknowledgement with the same batch ID and does not duplicate attempts', async () => {
    storage();
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(100000);
    const ids: string[] = [];
    let lose = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(init.body as string);
        ids.push(body.batchId);
        const response = await f.service.sync('a', body);
        if (lose) {
          lose = false;
          throw Error('lost reply');
        }
        return new Response(JSON.stringify(response));
      })
    );
    const session = new RunSession(
      run,
      () => {},
      () => {}
    );
    for (let i = 0; i < 50; i++)
      session.record({ type: 'move', direction: 'N' });
    await session.flush();
    await session.flush(true);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(expand((await f.service.active('a')).run!.actions)).toHaveLength(50);
  });
  it('ignores conflicting local logs and works with unavailable storage', async () => {
    const values = storage(),
      f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(10000);
    const checkpoint = await f.service.sync('a', {
      runId: run.runId,
      sequence: 1,
      batchId: 'b',
      actions: [{ type: 'move', direction: 'N', steps: 1 }],
    });
    values.set(
      `pitch-dark:run:${run.runId}`,
      JSON.stringify({
        challengeId: run.challenge.challenge.id,
        actions: [{ type: 'sonar' }],
      })
    );
    expect(
      new RunSession(
        checkpoint,
        () => {},
        () => {}
      ).actions
    ).toEqual(checkpoint.actions);
    vi.stubGlobal('localStorage', {
      getItem() {
        throw Error('blocked');
      },
      setItem() {
        throw Error('blocked');
      },
    });
    const session = new RunSession(
      checkpoint,
      () => {},
      () => {}
    );
    session.record({ type: 'sonar' });
    expect(expand(session.actions)).toHaveLength(2);
  });
});
