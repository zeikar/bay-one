import { fromLink, toLink } from './link';
import type { Blueprint } from './sim/blueprint';

export const KEY = 'bay-one:saved';
/** In letters. */
export const MOST_NAME = 24;

/** A machine the player saved, newest first. */
export interface Kept {
  id: number;
  name: string;
  /** As in a link, which is short and stays readable. */
  link: string;
}

const isKept = (raw: unknown): raw is Kept => {
  const { id, name, link } = (raw ?? {}) as Record<string, unknown>;
  return Number.isInteger(id) && typeof name === 'string' && typeof link === 'string';
};

/** The player's own machines, in this browser. Whatever changes them tells whether the browser kept it. */
export class Saved {
  /** With those that can't be read, which a newer version may have written. They are kept, but not shown. */
  private raw: unknown[] = [];
  /** Read once each. */
  private readonly machines = new Map<string, Blueprint | null>();

  constructor() {
    this.load();
  }

  /** Another tab may have changed something since. */
  load(): void {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      this.raw = Array.isArray(saved) ? saved : [];
    } catch {
      // Storage is blocked or holds nothing we wrote.
    }
  }

  private write(raw: unknown[]): boolean {
    try {
      localStorage.setItem(KEY, JSON.stringify(raw));
    } catch {
      return false; // Blocked or full.
    }
    this.raw = raw;
    return true;
  }

  get all(): Kept[] {
    return this.raw.filter(isKept).filter((k) => this.machine(k) !== null);
  }

  machine({ link }: Kept): Blueprint | null {
    if (!this.machines.has(link)) this.machines.set(link, fromLink(link));
    return this.machines.get(link)!;
  }

  /** Whether one of ours is just like it. */
  has(b: Blueprint): boolean {
    this.load();
    const link = toLink(b);
    return this.all.some((k) => k.link === link);
  }

  /** Gives it the first name that is free, after the saved one that it was made from if any: "Car", "Car 2". */
  add(b: Blueprint, nameOf: (n: number) => string, from?: string): boolean {
    this.load();
    const used = new Set(this.all.map((k) => k.name));
    const name = from === undefined ? nameOf : (n: number): string => `${from.replace(/ \d+$/, '').slice(0, MOST_NAME - 4)} ${n}`;
    let n = from === undefined ? 1 : 2;
    while (used.has(name(n))) n++;
    return this.insert({ name: name(n), link: toLink(b) }, 0);
  }

  insert(k: Omit<Kept, 'id'>, at: number): boolean {
    this.load();
    // Never one that was used before, or taking back a change could hit another machine.
    const id = this.raw.reduce<number>((most, r) => (isKept(r) ? Math.max(most, r.id + 1) : most), Date.now());
    return this.write([...this.raw.slice(0, at), { ...k, id }, ...this.raw.slice(at)]);
  }

  change(id: number, by: Partial<Omit<Kept, 'id'>>): boolean {
    this.load();
    if (!this.raw.some((r) => isKept(r) && r.id === id)) return false;
    return this.write(this.raw.map((r) => (isKept(r) && r.id === id ? { ...r, ...by } : r)));
  }

  /** Where it was, to put it back there. */
  remove(id: number): number | null {
    this.load();
    const at = this.raw.findIndex((r) => isKept(r) && r.id === id);
    return at >= 0 && this.write(this.raw.filter((_, i) => i !== at)) ? at : null;
  }
}
