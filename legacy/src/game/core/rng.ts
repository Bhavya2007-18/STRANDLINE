/**
 * Deterministic seeded PRNG (mulberry32) used by all Simulation systems.
 * Replaces Math.random() inside gameplay so scenario tests and replays are 100% reproducible.
 */
export class SeededRng {
  private state: number;
  private readonly initialSeed: number;

  constructor(seed = 0x57a4d11e) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  public reset(seed?: number): void {
    this.state = (seed !== undefined ? seed : this.initialSeed) >>> 0;
  }

  public getState(): number {
    return this.state >>> 0;
  }

  public setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Returns a deterministic float in [0, 1). */
  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  public int(minInclusive: number, maxExclusive: number): number {
    if (maxExclusive <= minInclusive) return minInclusive;
    return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
  }

  public chance(probability: number): boolean {
    return this.next() < probability;
  }

  public pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length)];
  }

  public fork(salt: number): SeededRng {
    return new SeededRng((this.state ^ Math.imul(salt >>> 0, 0x9e3779b1)) >>> 0);
  }
}
