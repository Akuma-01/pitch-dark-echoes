import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRunRoutes } from '../../src/server/runs/runRoutes';
import { RunSession } from '../../src/client/game/RunSession';
import { read, indexKey, dayKey, emptyIndex, emptyDay } from '../../src/server/community/community';
import { fixture, winning } from '../helpers/runFixture';

afterEach(() => vi.unstubAllGlobals());

function installMemoryStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  return values;
}

describe('P0 verification reliability and idempotency', () => {
  it('returns already_recorded for concurrent/duplicate submissions without double counting', async () => {
    const f = fixture();
    const run = await f.service.start('a', 'ranked', 'start-1');
    f.advance(10000);

    const [first, second] = await Promise.all([
      f.service.submit('a', run.runId, winning),
      f.service.submit('a', run.runId, winning),
    ]);
    expect(first.status).toBe('verified');
    expect(second.status).toBe('verified');
    expect([first.verificationState, second.verificationState].sort()).toEqual([
      'already_recorded',
      'verified',
    ]);
    expect(second.result).toEqual(first.result);

    const index = await read(f.redis, indexKey, emptyIndex());
    const day = await read(f.redis, dayKey('2026-11-18'), emptyDay());
    expect(index.total).toBe(1);
    expect(day.players).toHaveLength(1);
  });

  it('recovers transient Redis watch conflicts during verification without failing with 503', async () => {
    const f = fixture();
    const run = await f.service.start('a', 'ranked', 'start-2');
    f.advance(10000);

    // Simulate another user touching community:1:index once between watch and exec.
    const origWatch = f.redis.watch.bind(f.redis);
    let contendOnce = true;
    f.redis.watch = async (key: string) => {
      const tx = await origWatch(key);
      const origExec = tx.exec.bind(tx);
      tx.exec = async () => {
        if (contendOnce) {
          contendOnce = false;
          f.redis.versions.set(
            indexKey,
            (f.redis.versions.get(indexKey) ?? 0) + 1
          );
        }
        return origExec();
      };
      return tx;
    };

    const app = createRunRoutes(
      () => f.service,
      () => 'a',
      f.now
    );
    const res = await app.request('/submit', {
      method: 'POST',
      body: JSON.stringify({ runId: run.runId, actions: winning }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('verified');
    expect(body.verificationState).toBe('verified');
  });

  it('models explicit submitting -> pending -> verified/rejected states and prevents concurrent retry clicks', async () => {
    installMemoryStorage();
    const f = fixture();
    const run = await f.service.start('a', 'ranked', 'start-3');
    f.advance(10000);

    const app = createRunRoutes(
      () => f.service,
      () => 'a',
      f.now
    );
    let mode: 'network' | 'timeout' | 'ok' = 'network';
    let calls = 0;
    let releaseOk: (() => void) | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls++;
        if (mode === 'network') throw new TypeError('Failed to fetch');
        if (mode === 'timeout') {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          throw err;
        }
        await new Promise<void>((r) => (releaseOk = r));
        const res = await app.request('/submit', {
          method: 'POST',
          body: init.body ?? null,
        });
        return new Response(await res.text(), {
          status: res.status,
          headers: Object.fromEntries(res.headers),
        });
      })
    );

    const session = new RunSession(
      run,
      () => {},
      () => {}
    );
    for (const step of winning) {
      for (let i = 0; i < (step.type === 'move' ? step.steps : 1); i++) {
        session.record(
          step.type === 'move'
            ? { type: 'move', direction: step.direction }
            : { type: 'sonar' }
        );
      }
    }

    await session.submit();
    expect(session.verification?.state).toBe('pending');
    expect(session.verification?.reasonCode).toBe('NETWORK_ERROR');
    expect(session.run.runId).toBe(run.runId);

    mode = 'timeout';
    await session.submit();
    expect(session.verification?.state).toBe('pending');
    expect(session.verification?.reasonCode).toBe('REQUEST_TIMEOUT');

    mode = 'ok';
    const firstSubmit = session.submit();
    expect(session.verification?.state).toBe('submitting');
    expect(session.verification?.retried).toBe(true);
    const duplicateClick = session.submit();
    await new Promise((r) => setTimeout(r, 10));
    expect(calls).toBe(3); // single in-flight request while submitting
    releaseOk?.();
    await Promise.all([firstSubmit, duplicateClick]);
    expect(session.verification?.state).toBe('verified');
    expect(session.run.runId).toBe(run.runId);
  });

  it('transitions directly to rejected on server replay mismatch without marking pending', async () => {
    installMemoryStorage();
    const f = fixture();
    const run = await f.service.start('a', 'ranked', 'start-4');
    f.advance(10000);
    const app = createRunRoutes(
      () => f.service,
      () => 'a',
      f.now
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const res = await app.request('/submit', {
          method: 'POST',
          body: init.body ?? null,
        });
        return new Response(await res.text(), {
          status: res.status,
          headers: Object.fromEntries(res.headers),
        });
      })
    );

    const ended = vi.fn();
    const session = new RunSession(run, ended, () => {});
    // Incomplete actions that fail replay verification (never reached exit).
    session.record({ type: 'sonar' });
    await session.submit();

    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended.mock.calls[0]![0].status).toBe('rejected');
    expect(session.verification?.state).toBe('rejected');
    expect(session.verification?.reasonCode).toBe('NOT_COMPLETED');
  });

  it('keeps completed actions pending across 5xx failure, preserves runId on reload, and verifies cleanly once', async () => {
    const values = installMemoryStorage();
    const f = fixture();
    const run = await f.service.start('a', 'ranked', 'start-5');
    f.advance(10000);
    const app = createRunRoutes(
      () => f.service,
      () => 'a',
      f.now
    );

    let failServer = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        if (failServer) {
          return new Response(
            JSON.stringify({
              error: 'Busy',
              reasonCode: 'SERVER_UNAVAILABLE',
              verificationState: 'pending',
            }),
            { status: 503 }
          );
        }
        const res = await app.request('/submit', {
          method: 'POST',
          body: init.body ?? null,
        });
        return new Response(await res.text(), {
          status: res.status,
          headers: Object.fromEntries(res.headers),
        });
      })
    );

    const session = new RunSession(
      run,
      () => {},
      () => {}
    );
    for (const step of winning) {
      for (let i = 0; i < (step.type === 'move' ? step.steps : 1); i++) {
        session.record(
          step.type === 'move'
            ? { type: 'move', direction: step.direction }
            : { type: 'sonar' }
        );
      }
    }

    await session.submit();
    expect(session.verification?.state).toBe('pending');
    expect(session.verification?.reasonCode).toBe('SERVER_UNAVAILABLE');
    expect(values.has(`pitch-dark:pending-submit:${run.runId}`)).toBe(true);

    // Simulate reload with the still-active server snapshot and local pending payload.
    const reloaded = new RunSession(
      (await f.service.active('a')).run!,
      () => {},
      () => {}
    );
    expect(reloaded.run.runId).toBe(run.runId);
    expect(reloaded.verification?.state).toBe('pending');

    failServer = false;
    await reloaded.submit();
    expect(reloaded.verification?.state).toBe('verified');
    expect(values.has(`pitch-dark:pending-submit:${run.runId}`)).toBe(false);

    // Submitting a duplicate request to /submit returns already_recorded without double counting.
    const dupRes = await app.request('/submit', {
      method: 'POST',
      body: JSON.stringify({ runId: run.runId, actions: winning }),
    });
    expect(dupRes.status).toBe(200);
    const dupJson = await dupRes.json();
    expect(dupJson.verificationState).toBe('already_recorded');
    expect(dupJson.reasonCode).toBe('ALREADY_RECORDED');

    const index = await read(f.redis, indexKey, emptyIndex());
    expect(index.total).toBe(1);
  });
});
