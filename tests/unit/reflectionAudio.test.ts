import { afterEach, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/client/audio/AudioEngine';
import { gameConfig } from '../../src/shared/config/gameConfig';
afterEach(() => vi.unstubAllGlobals());
it('schedules the reflection tone at arrival and cancels scheduled sound on mute/reset', async () => {
  const starts: number[] = [];
  const frequencies: number[] = [];
  const stops = vi.fn();
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 5;
      destination = {};
      close = async () => {};
      createOscillator() {
        return {
          frequency: {
            setValueAtTime: (n: number) => frequencies.push(n),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: (n: number) => starts.push(n),
          stop: stops,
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
  const engine = new AudioEngine();
  await engine.ping(360);
  expect(starts).toEqual([5, 5.36]);
  expect(frequencies).toEqual([
    gameConfig.pingFrequencyHz,
    gameConfig.reflectionFrequencyHz,
  ]);
  stops.mockClear();
  engine.setMuted(true);
  expect(stops).toHaveBeenCalledTimes(2);
  await engine.ping(360);
  expect(starts).toHaveLength(2);
  engine.setMuted(false);
  await engine.ping(360);
  stops.mockClear();
  engine.silence();
  expect(stops).toHaveBeenCalledTimes(2);
  engine.dispose();
});
