import type { Blueprint } from '../sim/blueprint';
import { keyPairs } from '../sim/blueprint';
import type { Position } from '../sim/power';

/** The letters on the keys of all the levers in a machine. */
export const keysOf = (b: Blueprint): string[] => keyPairs.filter((_, i) => b.parts.some((p) => p.kind === 'lever' && (p.keys ?? 0) === i)).flatMap((pair) => pair.split(''));

/** The numbers of all the eyes in a machine, from 1. */
export const eyesOf = (b: Blueprint): number[] => [...new Set(b.parts.flatMap((p) => (p.kind === 'eye' ? [(p.number ?? 0) + 1] : [])))].sort();

/** Which keys were down from when on, in seconds. */
export type Tape = { at: number; keys: string[] }[];

/** The keys that are down, by hand or by the machine's code, and how that makes its levers stand. */
export class Keys {
  /** Newest last. Of the two keys of a lever, the newest one counts. */
  private hand: string[] = [];
  private code: string[] = [];
  private down: string[] = [];
  /** Where the levers that stay were left. */
  private readonly left = new Map<number, Position>();
  /** All that was down so far, which the same code would press again. */
  readonly tape: Tape = [];
  /** Whether a hand was ever in it. */
  touched = false;

  /** `now` is how long the machine has been running. */
  constructor(private readonly blueprint: Blueprint, private readonly now: () => number) {}

  /** Reads which way a lever in this machine stands. */
  readonly position = (part: number): Position => {
    const p = this.blueprint.parts[part];
    if (p?.kind !== 'lever') return 0;
    const pair = p.keys ?? 0;
    return p.stays ? (this.left.get(pair) ?? 0) : wayOf(this.down, pair);
  };

  press(key: string): void {
    // One that is down already, by a pad and by the keyboard, isn't pressed again.
    if (this.hand.includes(key) || !keysOf(this.blueprint).includes(key)) return;
    const pair = keyPairs.findIndex((p) => p.includes(key));
    // Or the code would put a lever that stays back as soon as the hand is off it.
    if (this.blueprint.parts.some((p) => p.kind === 'lever' && p.keys === pair && p.stays)) this.hold(this.code.filter((k) => !keyPairs[pair]!.includes(k)));
    this.touched = true;
    this.hand = [...this.hand, key];
    this.update();
  }

  release(key: string): void {
    this.hand = this.hand.filter((k) => k !== key);
    this.update();
  }

  letGo(): void {
    this.hand = [];
    this.update();
  }

  /** What the code holds from now on. A hand on either key of a lever goes first. */
  hold(keys: string[]): void {
    this.code = [...new Set(keys)];
    this.update();
  }

  /** Whether the code holds anything down. */
  get coded(): boolean {
    return this.code.length > 0;
  }

  held(key: string): boolean {
    return this.hand.includes(key);
  }

  /** Whether a key is down, or its lever was left that way. */
  on(key: string): boolean {
    const pair = keyPairs.findIndex((p) => p.includes(key));
    const way = keyPairs[pair]!.startsWith(key) ? 1 : -1;
    const stays = this.blueprint.parts.some((p) => p.kind === 'lever' && p.keys === pair && p.stays);
    return wayOf(this.down, pair) === way || (stays && this.left.get(pair) === way);
  }

  private update(): void {
    const before = this.down;
    this.down = keyPairs.flatMap((pair) => [...(ofPair(this.hand, pair) || ofPair(this.code, pair))]);
    if (this.down.join() === before.join()) return;
    for (const key of this.down) {
      if (before.includes(key)) continue;
      const pair = keyPairs.findIndex((p) => p.includes(key));
      const way = keyPairs[pair]!.startsWith(key) ? 1 : -1;
      this.left.set(pair, this.left.get(pair) === way ? 0 : way);
    }
    this.tape.push({ at: this.now(), keys: this.down });
  }
}

function wayOf(down: string[], pair: number): Position {
  const newest = ofPair(down, keyPairs[pair]!).at(-1);
  return newest === undefined ? 0 : keyPairs[pair]!.startsWith(newest) ? 1 : -1;
}

/** The keys of one lever, oldest first. */
const ofPair = (keys: string[], pair: string): string => keys.filter((k) => pair.includes(k)).join('');

/** What was pressed as code that does the same again, to the step. `whole` is false when only the start fits in `most` letters. */
export interface Written {
  code: string;
  whole: boolean;
}

/** Null when nothing was pressed. */
export function writeDown(tape: Tape, most: number): Written | null {
  // Thousandths are finer than the steps the machine moves in, so none of them is missed.
  const thousandths = tape.map(({ at }) => Math.round(at * 1000));
  let [code, now] = ['', 0];
  for (const [i, { keys }] of tape.entries()) {
    // Two keys pressed at once are one line. One let go and pressed again isn't: a lever that stays goes by that.
    const [before, then] = [tape[i - 1]?.keys ?? [], tape[i + 1]];
    if (then && thousandths[i + 1] === thousandths[i] && before.every((k) => keys.includes(k)) && keyPairs.every((pair) => ofPair(then.keys, pair).startsWith(ofPair(keys, pair)))) continue;
    const wait = thousandths[i]! - now;
    const next = `${wait > 0 ? `wait(${wait / 1000})\n` : ''}hold(${keys.map((k) => `"${k}"`).join(', ')})\n`;
    // Room for letting go at the end.
    if (code.length + next.length > most - 7) return { code: `${code}hold()\n`, whole: false };
    code += next;
    now = thousandths[i]!;
  }
  return code ? { code, whole: true } : null;
}
