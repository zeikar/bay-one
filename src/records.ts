import { parseBlueprint, weightOf } from './sim/blueprint';
import type { Blueprint } from './sim/blueprint';

/** The lightest machine that did a place at each of its sizes, in this browser. */
export class Records {
  private readonly best: (Blueprint | null)[];

  constructor(private readonly key: string, sizes: number) {
    this.best = Array.from({ length: sizes }, () => null);
    this.load();
  }

  private load(): void {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (!Array.isArray(saved)) return;
      this.best.forEach((had, i) => {
        const now = parseBlueprint(JSON.stringify(saved[i] ?? null));
        // One that is the same stays, or `holds` would no longer know the one in the bay.
        if (JSON.stringify(now) !== JSON.stringify(had)) this.best[i] = now;
      });
    } catch {
      // Storage is blocked or holds nothing we wrote, so what this page knows is all there is.
    }
  }

  at(size: number): Blueprint | null {
    return this.best[size] ?? null;
  }

  /** Whether this very blueprint is one of ours. A change makes a new one. */
  holds(b: Blueprint): boolean {
    return this.best.includes(b);
  }

  /** The size to try next, which is also the biggest that can be picked. */
  get next(): number {
    return Math.min(this.best.length - 1, this.best.reduce((most, b, i) => (b ? i + 1 : most), 0));
  }

  keep(size: number, b: Blueprint): void {
    // Another tab may have kept something since.
    this.load();
    const before = this.at(size);
    if (before && weightOf(before) <= weightOf(b)) return;
    this.best[size] = structuredClone(b);
    try {
      localStorage.setItem(this.key, JSON.stringify(this.best));
    } catch {
      // Then it lasts until the page is closed.
    }
  }
}
