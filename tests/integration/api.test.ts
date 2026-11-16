import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { telemetryConfig } from '../../src/shared/config/telemetryConfig';

const mocks = vi.hoisted(() => ({
  context: {
    userId: 't2_owner' as string | undefined,
    username: 'owner' as string | undefined,
    subredditName: 'test',
  },
  moderators: vi.fn(),
  createPost: vi.fn(),
  ready: vi.fn(),
}));
vi.mock('@devvit/web/server', () => ({
  context: mocks.context,
  reddit: {
    getModerators: () => ({ all: mocks.moderators }),
    submitCustomPost: mocks.createPost,
  },
}));
vi.mock('@devvit/analytics/server/reddit', () => ({
  telemetry: { appReady: mocks.ready },
}));
import { app } from '../../src/server/app';

describe('Phase 1 endpoints', () => {
  afterEach(() => {
    telemetryConfig.journeysEnabled = false;
  });
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.context.userId = 't2_owner';
    mocks.context.username = 'owner';
    mocks.moderators.mockResolvedValue([{ id: 't2_owner' }]);
    mocks.createPost.mockResolvedValue({ id: 't3_demo' });
  });
  it('bootstrap is spoiler-safe and does not fabricate community activity', async () => {
    const response = await app.request('/api/bootstrap');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mode: 'movement-prototype' });
  });
  it('requires a moderator even for a direct request with spoofed identity', async () => {
    mocks.moderators.mockResolvedValue([]);
    const response = await app.request('/internal/menu/post-create', {
      method: 'POST',
      body: JSON.stringify({ userId: 't2_owner', isModerator: true }),
    });
    expect(response.status).toBe(403);
    expect(mocks.createPost).not.toHaveBeenCalled();
  });
  it('rejects a logged-out caller before accessing Reddit', async () => {
    mocks.context.userId = undefined;
    expect(
      (await app.request('/internal/menu/post-create', { method: 'POST' }))
        .status
    ).toBe(403);
    expect(mocks.moderators).not.toHaveBeenCalled();
  });
  it('creates the named entry without baking in a challenge', async () => {
    const response = await app.request('/internal/menu/post-create', {
      method: 'POST',
    });
    expect(response.status).toBe(200);
    expect(mocks.createPost).toHaveBeenCalledWith({
      title: 'Pitch Dark: Echoes — movement prototype',
      entry: 'default',
    });
    expect(await response.json()).toEqual({
      navigateTo: 'https://reddit.com/r/test/comments/t3_demo',
    });
  });
  it('returns a useful error without leaking platform exceptions', async () => {
    mocks.createPost.mockRejectedValue(new Error('private details'));
    const response = await app.request('/internal/menu/post-create', {
      method: 'POST',
    });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private details');
  });
  it('forwards App.Ready without starting a journey or accepting custom metadata', async () => {
    telemetryConfig.journeysEnabled = true;
    mocks.ready.mockResolvedValue({
      receipt: { status: 'JOURNEY_RECEIPT_RECORDED' },
    });
    const response = await app.request('/api/telemetry/journey/app-ready', {
      method: 'POST',
      body: '{"userId":"spoofed"}',
    });
    expect(response.status).toBe(200);
    expect(mocks.ready).toHaveBeenCalledWith();
  });
  it('contains a telemetry failure', async () => {
    telemetryConfig.journeysEnabled = true;
    mocks.ready.mockRejectedValue(new Error('unavailable'));
    expect(
      (
        await app.request('/api/telemetry/journey/app-ready', {
          method: 'POST',
        })
      ).status
    ).toBe(503);
  });
  it('does not forward telemetry while Journeys is disabled', async () => {
    const response = await app.request('/api/telemetry/journey/app-ready', {
      method: 'POST',
    });
    expect(response.status).toBe(204);
    expect(mocks.ready).not.toHaveBeenCalled();
  });
});
