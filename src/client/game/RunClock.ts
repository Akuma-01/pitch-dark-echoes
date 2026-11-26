// Anchor the display to a server response. Wall time includes device sleep;
// the monotonic clock keeps a backwards clock adjustment from adding time.
export class RunClock {
  private wall = Date.now();
  private monotonic = performance.now();
  private server = this.wall;

  synchronize = (timestamp: number) => {
    this.server = timestamp;
    this.wall = Date.now();
    this.monotonic = performance.now();
  };

  now(): number {
    return (
      this.server +
      Math.max(Date.now() - this.wall, performance.now() - this.monotonic)
    );
  }
}
