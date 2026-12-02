import { describe, expect, it } from 'vitest';
import { fixture, winning } from '../helpers/runFixture';
import { gameConfig } from '../../src/shared/config/gameConfig';
import { layoutHash } from '../../src/server/challenge/generateChallenge';

describe('run issuance, checkpointing and verification', () => {
  it.each([1, 2] as const)(
    'verifies a saved rules v%i run with its original imprint threshold',
    async (version) => {
      const f = fixture();
      if (version === 2) {
        f.challenge.maze = { ...f.challenge.maze, rulesVersion: 2 };
        f.challenge.challenge.layoutHash = layoutHash({
          ...f.maze,
          rulesVersion: 2,
        });
      }
      const run = await f.service.start('a', 'ranked', 'first');
      const echoes = [{ type: 'sonar' }, { type: 'sonar' }] as const;
      f.advance(10000);
      await f.service.sync('a', {
        runId: run.runId,
        sequence: 1,
        batchId: 'echoes',
        actions: [...echoes],
      });
      // Simulate the daily provider changing while the persisted run is in progress.
      f.challenge.maze = {
        ...f.challenge.maze,
        rulesVersion: version === 1 ? 2 : 1,
      };
      const resumed = (await f.service.active('a')).run!;
      expect(resumed.challenge.maze.rulesVersion ?? 1).toBe(version);
      const end = await f.service.submit('a', resumed.runId, [
        ...echoes,
        ...winning.slice(1),
      ]);
      expect(end.status).toBe('verified');
      expect(end.result?.effectiveEchoCost).toBe(2);
      expect(end.result?.imprintedWallIds.includes('H:2:0')).toBe(
        version === 1
      );
    }
  );
  it('recovers checkpoint commit acknowledgement loss without appending twice', async () => {
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(10000);
    const request = {
      runId: run.runId,
      sequence: 1,
      batchId: 'batch',
      actions: [{ type: 'move' as const, direction: 'N' as const, steps: 3 }],
    };
    f.redis.fault = 'exec-after';
    await expect(f.service.sync('a', request)).rejects.toThrow('injected');
    const recovered = await f.service.sync('a', request);
    expect(recovered.sequence).toBe(1);
    expect(recovered.actions).toEqual(request.actions);
  });
  it('keeps the verified result stable across simultaneous submissions and retry without double counting', async () => {
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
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
    const result = (await f.service.active('a')).run!.result;
    expect(first.result).toEqual(result);
    expect(second.result).toEqual(result);
    f.advance(1000);
    const retried = await f.service.submit('a', run.runId, winning);
    expect(retried.verificationState).toBe('already_recorded');
    expect(retried.result).toEqual(result);
  });

  it('allows one ranked start, resumes it, and prevents early practice', async () => {
    const f = fixture();
    await expect(f.service.start('a', 'practice', 'p')).rejects.toThrow(
      'Finish'
    );
    const run = await f.service.start('a', 'ranked', 'first');
    expect((await f.service.start('a', 'ranked', 'first')).runId).toBe(
      run.runId
    );
    expect((await f.service.active('a')).run?.runId).toBe(run.runId);
    await expect(f.service.start('a', 'ranked', 'second')).rejects.toThrow(
      'Resume'
    );
    await f.service.abandon('a', run.runId);
    await expect(f.service.start('a', 'ranked', 'second')).rejects.toThrow(
      'already used'
    );
    expect((await f.service.start('a', 'practice', 'p')).mode).toBe('practice');
  });
  it('appends batches once, rejects conflicting/out-of-order batches, and restores actions', async () => {
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 'start');
    f.advance(10000);
    const request = {
      runId: run.runId,
      sequence: 1,
      batchId: 'batch1',
      actions: [{ type: 'move' as const, direction: 'N' as const, steps: 3 }],
    };
    const a = await f.service.sync('a', request);
    expect(await f.service.sync('a', request)).toEqual(a);
    await expect(
      f.service.sync('a', { ...request, batchId: 'different' })
    ).rejects.toThrow('conflict');
    await expect(
      f.service.sync('a', { ...request, batchId: 'batch2', sequence: 3 })
    ).rejects.toThrow('sequence');
    await expect(f.service.sync('b', request)).rejects.toThrow('not found');
    expect((await f.service.active('a')).run?.actions).toEqual(request.actions);
  });
  it('verifies server results once and keeps ranked results unchanged by practice', async () => {
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 'start');
    f.advance(10000);
    const verified = await f.service.submit('a', run.runId, winning);
    expect(verified.status).toBe('verified');
    expect(verified.result?.completionTimeMs).toBe(10000);
    expect(verified.result?.effectiveEchoCost).toBe(1);
    f.advance(1000);
    const duplicate = await f.service.submit('a', run.runId, winning);
    expect(duplicate.status).toBe('verified');
    expect(duplicate.verificationState).toBe('already_recorded');
    expect(duplicate.result).toEqual(verified.result);
    await expect(f.service.submit('a', run.runId, [])).rejects.toThrow('ended');
    const communityBefore = [...f.redis.values].filter(([key]) =>
      key.startsWith('community:')
    );
    const practice = await f.service.start('a', 'practice', 'practice');
    expect(practice.challenge).toEqual(run.challenge);
    f.advance(6000);
    const finish = await f.service.submit('a', practice.runId, winning);
    expect(finish.status).toBe('verified');
    expect(finish.result!.completionTimeMs).toBeLessThan(
      verified.result!.completionTimeMs
    );
    expect(
      [...f.redis.values].filter(([key]) => key.startsWith('community:'))
    ).toEqual(communityBefore);
    const stored = JSON.parse([...f.redis.values.values()][0]!);
    expect(stored.ranked[run.challenge.challenge.id].result).toEqual(
      verified.result
    );
  });
  it('rejects incomplete, too-fast, no-sonar, malformed and rewritten logs without granting another ranked attempt', async () => {
    const cases = [
      [],
      winning.slice(1),
      [{ type: 'move', direction: 'N', steps: -1 }],
      winning,
    ];
    for (const [index, actions] of cases.entries()) {
      const f = fixture(),
        run = await f.service.start('a', 'ranked', 's');
      if (index !== 3) f.advance(10000);
      expect((await f.service.submit('a', run.runId, actions)).status).toBe(
        'rejected'
      );
      await expect(f.service.start('a', 'ranked', 'again')).rejects.toThrow(
        'already used'
      );
    }
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    f.advance(10000);
    await f.service.sync('a', {
      runId: run.runId,
      batchId: 'b',
      sequence: 1,
      actions: [{ type: 'move', direction: 'N', steps: 1 }],
    });
    expect((await f.service.submit('a', run.runId, winning)).reason).toContain(
      'rewrites'
    );
  });
  it('expires runs using server time, preserves old-day identity across midnight, and enforces ownership', async () => {
    const f = fixture(),
      run = await f.service.start('a', 'ranked', 's');
    await expect(f.service.submit('b', run.runId, winning)).rejects.toThrow(
      'not found'
    );
    f.advance(gameConfig.run.maxDurationMs);
    expect((await f.service.active('a')).run?.status).toBe('expired');
    await expect(f.service.submit('a', run.runId, winning)).rejects.toThrow(
      'ended'
    );
    const second = fixture();
    second.advance(12 * 60 * 60 * 1000 - 5000);
    const r = await second.service.start('a', 'ranked', 's');
    second.advance(10000);
    const finished = await second.service.submit('a', r.runId, winning);
    expect(finished.status).toBe('verified');
    expect(finished.challenge.challenge.id).toBe('2026-11-18:v1');
    expect(new Date(second.now()).toISOString().slice(0, 10)).toBe(
      '2026-11-19'
    );
  });
  it('does not consume a start on failures before commit and recovers lost commit acknowledgements', async () => {
    for (const stage of ['watch', 'get', 'multi', 'set', 'exec-before']) {
      const f = fixture();
      f.redis.fault = stage;
      await expect(f.service.start('a', 'ranked', 's')).rejects.toThrow(
        'injected'
      );
      expect(f.redis.values.size).toBe(0);
      expect((await f.service.start('a', 'ranked', 's')).status).toBe('active');
    }
    const f = fixture();
    f.redis.fault = 'exec-after';
    await expect(f.service.start('a', 'ranked', 's')).rejects.toThrow(
      'injected'
    );
    const run = await f.service.start('a', 'ranked', 's');
    expect(run.runId).toBe('run-1');
    f.advance(10000);
    f.redis.fault = 'exec-after';
    await expect(f.service.submit('a', run.runId, winning)).rejects.toThrow(
      'injected'
    );
    expect((await f.service.submit('a', run.runId, winning)).status).toBe(
      'verified'
    );
  });
  it('allows only one winner under conflicting WATCH transactions', async () => {
    const f = fixture();
    const outcomes = await Promise.allSettled([
      f.service.start('a', 'ranked', 'one'),
      f.service.start('a', 'ranked', 'two'),
    ]);
    expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      Object.keys(JSON.parse([...f.redis.values.values()][0]!).ranked)
    ).toHaveLength(1);
  });
});
