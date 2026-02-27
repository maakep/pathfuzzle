/**
 * Seeded pseudo-random number generator using the mulberry32 algorithm.
 * Produces deterministic sequences given the same seed, which is essential
 * for reproducible daily puzzles.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max). */
  nextInt(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min));
  }

  /** Returns a new shuffled copy of the array (Fisher-Yates). */
  shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /** Pick a random element from an array. */
  pick<T>(array: T[]): T {
    return array[this.nextInt(0, array.length)];
  }

  /** Create a SeededRandom from a string seed (hashed to a number). */
  static fromString(str: string): SeededRandom {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
    }
    return new SeededRandom(hash >>> 0);
  }
}
