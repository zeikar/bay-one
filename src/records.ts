import { parseBlueprint, weightOf } from './sim/blueprint';
import type { Blueprint } from './sim/blueprint';
import { gaps } from './sim/yard';

const KEY = 'bay-one:gaps';

/** The lightest machine that crossed each gap in this browser. */
export class Records {
  private readonly best: (Blueprint | null)[] = gaps.map(() => null);

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) gaps.forEach((_, i) => (this.best[i] = parseBlueprint(JSON.stringify(saved[i] ?? null))));
    } catch {
      // Storage is blocked or holds nothing we wrote, so what this page knows is all there is.
    }
  }

  at(gap: number): Blueprint | null {
    return this.best[gap] ?? null;
  }

  /** Whether this very blueprint is one of ours. A change makes a new one. */
  holds(b: Blueprint): boolean {
    return this.best.includes(b);
  }

  /** The gap to try next, which is also the widest that can be picked. */
  get next(): number {
    return Math.min(gaps.length - 1, this.best.reduce((widest, b, i) => (b ? i + 1 : widest), 0));
  }

  keep(gap: number, b: Blueprint): void {
    // Another tab may have crossed something since.
    this.load();
    const before = this.at(gap);
    if (before && weightOf(before) <= weightOf(b)) return;
    this.best[gap] = structuredClone(b);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.best));
    } catch {
      // Then it lasts until the page is closed.
    }
  }
}
