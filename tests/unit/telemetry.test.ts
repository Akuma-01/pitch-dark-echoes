import { beforeEach, describe, expect, it, vi } from 'vitest';

const ready = vi.hoisted(() => vi.fn());
vi.mock('@devvit/analytics/client/reddit', () => ({
  telemetry: { appReady: ready },
}));

describe('optional App.Ready telemetry', () => {
  beforeEach(() => {
    vi.resetModules();
    ready.mockReset();
  });

  it('makes no request with the default disabled configuration', async () => {
    const { reportReady } = await import('../../src/client/telemetry/ready');
    reportReady();
    expect(ready).not.toHaveBeenCalled();
  });

  it('sends once when explicitly enabled', async () => {
    const { telemetryConfig } =
      await import('../../src/shared/config/telemetryConfig');
    telemetryConfig.journeysEnabled = true;
    ready.mockResolvedValue({});
    const { reportReady } = await import('../../src/client/telemetry/ready');
    reportReady();
    reportReady();
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('contains SDK rejection without blocking the screen', async () => {
    const { telemetryConfig } =
      await import('../../src/shared/config/telemetryConfig');
    telemetryConfig.journeysEnabled = true;
    ready.mockRejectedValue(new Error('not approved'));
    const { reportReady } = await import('../../src/client/telemetry/ready');
    expect(() => reportReady()).not.toThrow();
    await Promise.resolve();
  });
});
