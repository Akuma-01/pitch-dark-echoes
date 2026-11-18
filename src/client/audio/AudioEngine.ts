import { gameConfig } from '../../shared/config/gameConfig';

export class AudioEngine {
  private context: AudioContext | undefined;
  private active = new Set<OscillatorNode>();
  private muted = false;
  private disposed = false;
  private generation = 0;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.silence();
  }
  silence(): void {
    this.generation++;
    this.active.forEach((oscillator) => {
      try {
        oscillator.stop();
      } catch {
        /* Already ended. */
      }
    });
    this.active.clear();
  }
  async ping(reflectionDelayMs?: number): Promise<void> {
    if (this.disposed || this.muted || document.hidden) return;
    const generation = this.generation;
    try {
      // Construction/resume is reached only from an accepted user-triggered echo.
      const context = (this.context ??= new AudioContext());
      if (context.state === 'suspended') await context.resume();
      if (
        this.disposed ||
        this.muted ||
        document.hidden ||
        generation !== this.generation
      )
        return;
      const tone = (
        delayMs: number,
        frequencyHz: number,
        endFrequencyHz: number,
        durationMs: number,
        volume: number
      ) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + delayMs / 1000;
        const end = start + durationMs / 1000;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequencyHz, start);
        oscillator.frequency.exponentialRampToValueAtTime(endFrequencyHz, end);
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(
          volume,
          start + gameConfig.pingAttackMs / 1000
        );
        gain.gain.exponentialRampToValueAtTime(gameConfig.pingEndGain, end);
        oscillator.connect(gain);
        gain.connect(context.destination);
        this.active.add(oscillator);
        oscillator.onended = () => {
          this.active.delete(oscillator);
          oscillator.disconnect();
          gain.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(end);
      };
      tone(
        0,
        gameConfig.pingFrequencyHz,
        gameConfig.pingEndFrequencyHz,
        gameConfig.pingDurationMs,
        gameConfig.pingGain
      );
      if (
        reflectionDelayMs !== undefined &&
        Number.isFinite(reflectionDelayMs) &&
        reflectionDelayMs >= 0
      )
        tone(
          reflectionDelayMs,
          gameConfig.reflectionFrequencyHz,
          gameConfig.reflectionEndFrequencyHz,
          gameConfig.reflectionDurationMs,
          gameConfig.reflectionGain
        );
    } catch {
      // Unsupported or blocked audio never changes game state.
    }
  }
  dispose(): void {
    this.disposed = true;
    this.silence();
    void this.context?.close().catch(() => undefined);
  }
}
