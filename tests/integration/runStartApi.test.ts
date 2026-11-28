import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as dailyGenerator from '../../src/server/challenge/generateChallenge';
import { RedisRunDouble } from '../helpers/runFixture';
import { app } from '../../src/server/app';
import { runRequest } from '../../src/client/game/RunSession';
import type { PublicRun } from '../../src/shared/runs/types';

const sdk = vi.hoisted(() => ({
  context: { userId: undefined as string | undefined },
  secret: vi.fn(),
}));

class InstallationRedis extends RedisRunDouble {
  daily = new Map<string, string>();
  async hGet(key: string, field: string) {
    this.fail('challenge-read');
    return this.daily.get(key + ':' + field);
  }
  async hSetNX(key: string, field: string, value: string) {
    const id = key + ':' + field;
    if (this.daily.has(id)) return 0;
    this.daily.set(id, value);
    return 1;
  }
}
let store: InstallationRedis;
vi.mock('@devvit/web/server', () => ({
  context: sdk.context,
  settings: { get: sdk.secret },
  get redis() {
    return store;
  },
  reddit: {},
}));
vi.mock('@devvit/analytics/server/reddit', () => ({ telemetry: {} }));

const requestId = 'f2290676-19cb-463c-86c0-8fe94e797692';
const body = { mode: 'ranked', requestId };
const post = (operation: string, payload: unknown) =>
  app.request('/api/runs/' + operation, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
const active = async () => (await app.request('/api/runs/active')).json();
beforeEach(() => {
  store = new InstallationRedis();
  sdk.context.userId = 'fixture-owner';
  sdk.secret.mockReset().mockResolvedValue('private-test-setting');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('starts through the client contract, resumes the same ranked run and gates practice', async () => {
  vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
    app.request(path, init)
  );
  const ranked = await runRequest<PublicRun>('start', body);
  expect(ranked).toMatchObject({ mode: 'ranked', status: 'active' });
  expect((await active()).run).toEqual(ranked);
  expect(await (await post('start', body)).json()).toEqual(ranked);
  expect(
    (await post('start', { ...body, requestId: 'other-start' })).status
  ).toBe(409);
  expect(
    (await post('start', { mode: 'practice', requestId: 'practice' })).status
  ).toBe(409);
  expect((await post('abandon', { runId: ranked.runId })).status).toBe(200);
  expect(
    (await post('start', { ...body, requestId: 'another-start' })).status
  ).toBe(409);
  const practice = await post('start', {
    mode: 'practice',
    requestId: 'practice',
  });
  expect(practice.status).toBe(200);
  expect(await practice.json()).toMatchObject({
    mode: 'practice',
    status: 'active',
  });
  sdk.context.userId = 'other-fixture-owner';
  expect(await active()).toEqual({ run: null, rankedAvailable: true });
});

it.each([
  { requestId },
  { ...body, mode: 'casual' },
  { mode: 'ranked' },
  { ...body, requestId: 'invalid id' },
])(
  'rejects an invalid start body before challenge lookup: %j',
  async (payload) => {
    expect((await post('start', payload)).status).toBe(400);
    expect(sdk.secret).not.toHaveBeenCalled();
    expect(store.values.size).toBe(0);
  }
);

it('refreshes a stale difficulty preview without consuming a ranked attempt', async () => {
  const stale = await post('start', {
    ...body,
    expectedDailyId: '2000-01-01:v1',
  });
  expect(stale.status).toBe(409);
  expect(await active()).toEqual({ run: null, rankedAvailable: true });
  const summary = await (
    await app.request('/api/challenge?view=summary')
  ).json();
  expect(
    (await post('start', { ...body, expectedDailyId: summary.id })).status
  ).toBe(200);
});

it('requires the Devvit user on both routes', async () => {
  sdk.context.userId = undefined;
  expect((await post('start', body)).status).toBe(401);
  expect((await app.request('/api/runs/active')).status).toBe(401);
  expect(sdk.secret).not.toHaveBeenCalled();
});

it('can probe challenge readiness with practice while ranked is still available', async () => {
  const practice = { mode: 'practice', requestId };
  sdk.secret.mockResolvedValueOnce(undefined);
  expect((await post('start', practice)).status).toBe(503);
  const ready = await post('start', practice);
  expect(ready.status).toBe(409);
  expect(await ready.json()).toEqual({
    error: 'Finish the ranked attempt before practice.',
  });
  expect(await active()).toEqual({ run: null, rankedAvailable: true });
});

it.each([
  ['request-read', 'request', 'RUN_START_UNAVAILABLE'],
  ['missing seed', 'challenge.seed', 'DAILY_CHALLENGE_NOT_CONFIGURED'],
  ['generation', 'challenge.resolve', 'DAILY_CHALLENGE_UNAVAILABLE'],
  ['challenge-read', 'challenge.resolve', 'DAILY_CHALLENGE_UNAVAILABLE'],
  ['exec-before', 'run.persist', 'RUN_START_UNAVAILABLE'],
  ['exec-after', 'run.persist', 'RUN_START_UNAVAILABLE'],
] as const)(
  'contains %s and safely retries with the original request ID',
  async (fault, stage, code) => {
    if (fault === 'request-read')
      vi.spyOn(
        ReadableStreamDefaultReader.prototype,
        'read'
      ).mockRejectedValueOnce(Error('private fixture read failure'));
    else if (fault === 'missing seed')
      sdk.secret.mockResolvedValueOnce(undefined);
    else if (fault === 'generation')
      vi.spyOn(dailyGenerator, 'generateChallenge').mockImplementationOnce(
        () => {
          throw Error('private fixture failure');
        }
      );
    else store.fault = fault;
    const failed = await post('start', body);
    expect(failed.status).toBe(503);
    const state = await active();
    expect(state.rankedAvailable).toBe(fault !== 'exec-after');
    if (fault !== 'exec-after') expect(state.run).toBeNull();
    const retry = await post('start', body);
    expect(retry.status).toBe(200);
    const run = await retry.json();
    expect((await active()).run).toEqual(run);
    if (fault === 'exec-after') expect(run.runId).toBe(state.run.runId);
    const error = await failed.json();
    expect(JSON.stringify(error)).not.toMatch(/fixture|seed_secret|injected/i);
    expect(error).toEqual({
      error: expect.any(String),
      code,
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(failed.headers.get('X-Request-ID')).toBe(error.requestId);
    expect(console.error).toHaveBeenCalledWith('Run start failed', {
      operation: 'start',
      stage,
      requestId: error.requestId,
      code,
    });
  }
);
