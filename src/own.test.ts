import { beforeEach, expect, it, vi } from 'vitest';
import * as examples from './examples';
import { Line, Own } from './own';
import { Saved } from './saved';
import type { Blueprint } from './sim/blueprint';

const KEY = 'bay-one:machine';
const blocks = (n: number): Blueprint => ({ v: 3, parts: Array.from({ length: n }, (_, i) => ({ kind: 'block', at: [i, 0, 0], turn: 0 })), cables: [] });
const tab = (): Own => new Own(new Saved(), (n) => `Machine ${n}`);
const last = (): number => JSON.parse(localStorage.getItem(KEY)!).parts.length;
/** How many parts each saved one has. */
const saved = (): number[] => { const s = new Saved(); return s.all.map((k) => s.machine(k)!.parts.length); };
/** Another machine comes into the bay. */
const bring = (b: Blueprint, name?: string): Line => new Line(b, name);

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});

it('begins with the address, then the last machine, then the example', () => {
  const [b, line] = tab().begin(null, examples.car);
  expect([b, line.came]).toEqual([examples.car, examples.car]);
  tab().keep(blocks(2), line);
  expect(tab().begin(null, examples.car)).toMatchObject([blocks(2), { came: null }]);
  expect(tab().begin(blocks(3), examples.car)).toMatchObject([blocks(3), { came: blocks(3) }]);
});

it('goes along with changes, also after a reload, and saves no copies', () => {
  const first = tab();
  const [, line] = first.begin(null, examples.car);
  expect(first.keep(blocks(1), line)).toBe('kept');
  first.keep(blocks(2), line);
  const again = tab();
  const [, same] = again.begin(blocks(2), examples.car);
  expect(again.keep(blocks(3), same)).toBe('kept');
  expect([last(), saved()]).toEqual([3, []]);
});

it('forgets nothing for a look, and saves the old one when the other is changed', () => {
  const own = tab();
  const [, line] = own.begin(null, examples.car);
  own.keep(blocks(2), line);
  const frog = bring(examples.frog);
  expect(own.keep(examples.frog, frog)).toBe('kept');
  expect([last(), saved()]).toEqual([2, []]);
  expect(own.keep(blocks(5), frog)).toBe('put aside');
  expect(own.keep(blocks(6), frog)).toBe('kept');
  expect([last(), saved()]).toEqual([6, [2]]);
  // The same example again is another machine all the same.
  expect(own.keep(blocks(7), bring(examples.frog))).toBe('put aside');
  expect(saved()).toEqual([6, 2]);
});

it('isn’t led astray by undo and redo', () => {
  const own = tab();
  const [, line] = own.begin(null, examples.car);
  const mine = blocks(2);
  own.keep(mine, line);
  const frog = bring(examples.frog);
  for (const [b, l] of [[examples.frog, frog], [mine, line], [examples.frog, frog]] as const) own.keep(b, l);
  expect(own.keep(blocks(5), frog)).toBe('put aside');
  // Undone, the frog isn't worth a place among the saved ones.
  own.keep(examples.frog, frog);
  expect(own.keep(mine, line)).toBe('kept');
  expect([last(), saved()]).toEqual([2, [2]]);
});

it('gives up what was undone, also back at a machine that was only looked at', () => {
  const own = tab();
  const [, car] = own.begin(null, examples.car);
  const frog = bring(examples.frog);
  own.keep(blocks(5), frog);
  own.keep(examples.car, car);
  expect(own.keep(blocks(2), car)).toBe('kept');
  const again = tab();
  const [mine, line] = again.begin(null, examples.car);
  again.keep(blocks(6), bring(examples.frog));
  expect(again.keep(mine, line)).toBe('kept');
  expect([last(), saved()]).toEqual([2, [2]]);
});

it('names what it saves after the saved one it was made from', () => {
  const own = tab();
  own.begin(null, examples.car);
  own.keep(blocks(2), bring(blocks(1), 'Bob'));
  own.keep(blocks(3), bring(blocks(1), 'Bob 2'));
  own.keep(blocks(4), bring(blocks(1)));
  own.keep(blocks(5), bring(blocks(1)));
  expect(new Saved().all.map((k) => k.name)).toEqual(['Machine 1', 'Bob 3', 'Bob 2']);
});

it('saves what another tab built meanwhile', () => {
  const [one, other] = [tab(), tab()];
  const [, line] = one.begin(null, examples.car);
  const [, linked] = other.begin(blocks(9), examples.car);
  one.keep(blocks(2), line);
  one.keep(blocks(3), line);
  expect(other.keep(blocks(8), linked)).toBe('put aside');
  expect(one.keep(blocks(4), line)).toBe('put aside');
  expect([last(), saved()]).toEqual([4, [8, 3]]);
});

it('keeps the old one when there is no room to save it', () => {
  const own = tab();
  const [, line] = own.begin(null, examples.car);
  own.keep(blocks(2), line);
  const { getItem } = localStorage;
  vi.stubGlobal('localStorage', { getItem, setItem: () => { throw new Error('full'); } });
  expect(own.keep(blocks(5), bring(examples.frog))).toBe('no room');
  vi.stubGlobal('localStorage', undefined);
  expect(tab().keep(blocks(5), bring(examples.frog))).toBe('kept');
});
