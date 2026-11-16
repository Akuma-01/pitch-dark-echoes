import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/client/audio/AudioEngine';

describe('user-triggered synthesized audio', () => {
  const start = vi.fn();
  const stop = vi.fn();
  const close = vi.fn();
  const resume = vi.fn();
  const construct = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    close.mockResolvedValue(undefined);
    resume.mockResolvedValue(undefined);
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        currentTime = 0;
        destination = {};
        constructor() {
          construct();
        }
        resume = resume;
        close = close;
        createOscillator() {
          return {
            type: 'sine',
            frequency: {
              setValueAtTime: vi.fn(),
              exponentialRampToValueAtTime: vi.fn(),
            },
            connect: vi.fn(),
            disconnect: vi.fn(),
            start,
            stop,
          };
        }
        createGain() {
          return {
            gain: {
              setValueAtTime: vi.fn(),
              linearRampToValueAtTime: vi.fn(),
              exponentialRampToValueAtTime: vi.fn(),
            },
            connect: vi.fn(),
            disconnect: vi.fn(),
          };
        }
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  it('does not create an audio context until an explicit ping', async () => {
    const engine = new AudioEngine();
    expect(construct).not.toHaveBeenCalled();
    await engine.ping();
    expect(construct).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    engine.dispose();
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('silences current audio and prevents muted/hidden pings', async () => {
    const engine = new AudioEngine();
    await engine.ping();
    stop.mockClear();
    engine.setMuted(true);
    expect(stop).toHaveBeenCalled();
    await engine.ping();
    expect(start).toHaveBeenCalledTimes(1);
    engine.setMuted(false);
    vi.stubGlobal('document', { hidden: true });
    await engine.ping();
    expect(start).toHaveBeenCalledTimes(1);
    engine.dispose();
  });
  it('does not emit a delayed ping after mute while resume is pending', async () => {
    let finish!: () => void;
    resume.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      })
    );
    const engine = new AudioEngine();
    const pending = engine.ping();
    engine.setMuted(true);
    finish();
    await pending;
    expect(start).not.toHaveBeenCalled();
    engine.dispose();
  });
  it('contains unsupported audio and permission errors', async () => {
    resume.mockRejectedValue(new Error('blocked'));
    const engine = new AudioEngine();
    await expect(engine.ping()).resolves.toBeUndefined();
    expect(start).not.toHaveBeenCalled();
    engine.dispose();
  });
});
