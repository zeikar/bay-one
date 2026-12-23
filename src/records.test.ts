import { beforeEach, expect, it, vi } from 'vitest';
import { Records } from './records';
import type { Blueprint } from './sim/blueprint';

const blocks = (n: number): Blueprint => ({ v: 3, parts: Array.from({ length: n }, (_, i) => ({ kind: 'block', at: [i, 0, 0], turn: 0 })), cables: [] });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});

it('keeps the lightest machine for each gap, and opens the next one', () => {
  const r = new Records();
  expect(r.next).toBe(0);
  r.keep(0, blocks(3));
  r.keep(0, blocks(4));
  r.keep(0, blocks(2));
  expect(r.next).toBe(1);
  expect(new Records().at(0)?.parts).toHaveLength(2);
});

it('keeps what another tab crossed meanwhile', () => {
  const [old, other] = [new Records(), new Records()];
  other.keep(0, blocks(2));
  other.keep(1, blocks(2));
  old.keep(0, blocks(3));
  expect(new Records().next).toBe(2);
  expect(new Records().at(0)?.parts).toHaveLength(2);
});

it('starts over from storage that holds something else, and works without any', () => {
  localStorage.setItem('bay-one:gaps', '[{"v":9},null,');
  expect(new Records().next).toBe(0);
  vi.stubGlobal('localStorage', undefined);
  const r = new Records();
  r.keep(0, blocks(1));
  expect(r.next).toBe(1);
});

it('knows its own copy from the machine that was handed in', () => {
  const [r, b] = [new Records(), blocks(2)];
  r.keep(0, b);
  expect(r.holds(b)).toBe(false);
  expect(r.holds(r.at(0)!)).toBe(true);
});
