export class ObjectPool<T extends object> {
  readonly items: readonly T[];
  private readonly indices = new Map<T, number>();
  private readonly free: Int32Array;
  private readonly active: Int32Array;
  private readonly positions: Int32Array;
  private freeCount: number;
  activeCount = 0;
  exhaustions = 0;

  constructor(
    capacity: number,
    create: () => T,
    private readonly reset: (item: T) => void
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 0)
      throw new Error('Invalid pool capacity.');
    this.items = Array.from({ length: capacity }, create);
    this.free = new Int32Array(capacity);
    this.active = new Int32Array(capacity);
    this.positions = new Int32Array(capacity).fill(-1);
    this.freeCount = capacity;
    for (let i = 0; i < capacity; i++) {
      this.indices.set(this.items[i]!, i);
      this.free[i] = i;
    }
  }
  acquire(): T | undefined {
    if (!this.freeCount) {
      this.exhaustions++;
      return undefined;
    }
    const index = this.free[--this.freeCount]!;
    const item = this.items[index]!;
    this.reset(item);
    this.positions[index] = this.activeCount;
    this.active[this.activeCount++] = index;
    return item;
  }
  release(item: T): boolean {
    const index = this.indices.get(item);
    if (index === undefined || this.positions[index] === -1) return false;
    const position = this.positions[index]!;
    const last = this.active[--this.activeCount]!;
    this.active[position] = last;
    this.positions[last] = position;
    this.positions[index] = -1;
    this.free[this.freeCount++] = index;
    this.reset(item);
    return true;
  }
  at(activeIndex: number): T {
    if (activeIndex < 0 || activeIndex >= this.activeCount)
      throw new Error('Inactive pool slot.');
    return this.items[this.active[activeIndex]!]!;
  }
  clear(): void {
    while (this.activeCount) this.release(this.at(this.activeCount - 1));
  }
}
