import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateChallenge } from '../../src/server/challenge/generateChallenge';
import { decodeMaze } from '../../src/shared/challenge/dailyChallenge';
const mocks = vi.hoisted(() => ({
  records: new Map<string, string>(),
  secret: vi.fn(),
}));
vi.mock('@devvit/web/server', () => ({
  context: {},
  reddit: {},
  settings: { get: mocks.secret },
  redis: {
    async hGet(k: string, f: string) {
      return mocks.records.get(k + f);
    },
    async hSetNX(k: string, f: string, v: string) {
      if (mocks.records.has(k + f)) return 0;
      mocks.records.set(k + f, v);
      return 1;
    },
  },
}));
vi.mock('@devvit/analytics/server/reddit', () => ({
  telemetry: { appReady: vi.fn() },
}));
import { app } from '../../src/server/app';
beforeEach(() => {
  mocks.records.clear();
  mocks.secret.mockReset();
  mocks.secret.mockResolvedValue('test-only-secret-api');
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
describe('daily challenge API', () => {
  it('serves only the server-current day and excludes seed material', async () => {
    const response = await app.request(
      '/api/challenge?date=2099-01-01&generatorVersion=100'
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const data = await response.json();
    expect(data.challenge.id).toBe('2026-11-18:v1');
    expect(decodeMaze(data.maze).cells.length).toBe(100);
    expect(JSON.stringify(data)).not.toContain('test-only-secret-api');
    expect(JSON.stringify(data)).not.toContain('seed');
    expect(mocks.secret).toHaveBeenCalledWith('MAZE_SEED_SECRET');
  });
  it('previews the published difficulty without maze cells and preserves a previously published v1 slot', async () => {
    const date = '2026-11-27';
    vi.setSystemTime(new Date(date + 'T00:00:00Z'));
    const summary = await (
      await app.request('/api/challenge?view=summary')
    ).json();
    const full = await (await app.request('/api/challenge')).json();
    expect(summary).toEqual(full.challenge);
    expect(summary.id).toBe(date + ':v2');
    expect(summary.difficulty).toBe(full.maze.difficulty);
    expect(summary).not.toHaveProperty('maze');
    const legacy = generateChallenge(date, 'previously-published-fixture');
    mocks.records.set('challenges:daily:1' + date, JSON.stringify(legacy));
    expect(await (await app.request('/api/challenge')).json()).toEqual(legacy);
  });
  it('fails closed on missing secret, with a fixed server diagnostic and safe client error', async () => {
    mocks.secret.mockResolvedValue(undefined);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await app.request('/api/challenge');
    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalledWith(
      'MAZE_SEED_SECRET must be configured as a global app secret.'
    );
    expect(await response.text()).not.toContain('MAZE_SEED_SECRET');
    expect(mocks.records.size).toBe(0);
  });
  it('contains SDK failures and advances on UTC midnight without replacing the previous day', async () => {
    mocks.secret.mockRejectedValueOnce(new Error('private platform detail'));
    const failure = await app.request('/api/challenge');
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain('private');
    const first = await (await app.request('/api/challenge')).json();
    vi.setSystemTime(new Date('2026-11-19T00:00:00Z'));
    const second = await (await app.request('/api/challenge')).json();
    expect(first.challenge.id).not.toBe(second.challenge.id);
    expect(mocks.records.size).toBe(2);
  });
});
