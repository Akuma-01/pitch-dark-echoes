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
  async ping(): Promise<void> {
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
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime;
      const end = start + gameConfig.pingDurationMs / 1000;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(gameConfig.pingFrequencyHz, start);
      oscillator.frequency.exponentialRampToValueAtTime(
        gameConfig.pingEndFrequencyHz,
        end
      );
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(
        gameConfig.pingGain,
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
