import * as examples from './examples';
import { toLink } from './link';
import type { Saved } from './saved';
import type { Blueprint } from './sim/blueprint';
import { parseBlueprint } from './sim/blueprint';

const KEY = 'bay-one:machine';

/** One machine through all its changes. */
export class Line {
  private static lines = 0;
  /** Later ones have more. */
  readonly order = Line.lines++;

  /** How it came into the bay, or null for the one from last time, and the name it had if it was a saved one. */
  constructor(readonly came: Blueprint | null, readonly name?: string) {}
}

const alike = (a: Blueprint, b: Blueprint): boolean => toLink(a) === toLink(b);

function read(): Blueprint | null {
  try {
    return parseBlueprint(localStorage.getItem(KEY) ?? '');
  } catch {
    return null; // Storage is blocked.
  }
}

/** The machine the player built last, in this browser. Before another takes its place, it goes to the saved ones. */
export class Own {
  /** As this tab knows it. */
  private last = read();
  private line: Line | null = null;

  constructor(private readonly saved: Saved, private readonly nameOf: (n: number) => string) {}

  /** What to begin with: the machine in the address, the one from last time, or else this one. */
  begin(address: Blueprint | null, otherwise: Blueprint): [Blueprint, Line] {
    const { last } = this;
    if (last && (!address || alike(address, last))) return [last, (this.line = new Line(null))];
    const b = address ?? otherwise;
    return [b, new Line(b)];
  }

  /** The one in the bay now. A look at another machine or an empty bay is no reason to forget the player's own. */
  keep(b: Blueprint, line: Line): 'kept' | 'put aside' | 'no room' {
    if (b.parts.length === 0 || b === line.came || b === this.last) return 'kept';
    const there = read();
    const otherTab = there !== null && !(this.last && alike(there, this.last));
    // Only undo gets back to an earlier one, and what was undone isn't worth saving.
    const replaced = otherTab || line.order > (this.line?.order ?? -1);
    let aside = false;
    if (there && replaced && ![b, ...Object.values(examples)].some((o) => alike(o, there)) && !this.saved.has(there)) {
      if (!this.saved.add(there, this.nameOf, otherTab ? undefined : this.line?.name)) return 'no room';
      aside = true;
    }
    this.last = b;
    this.line = line;
    try {
      localStorage.setItem(KEY, JSON.stringify(b));
    } catch {
      // Then the address is all there is.
    }
    return aside ? 'put aside' : 'kept';
  }
}
