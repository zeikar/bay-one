import { beforeEach, expect, it, vi } from 'vitest';
import * as examples from './examples';
import { toLink } from './link';
import { Saved } from './saved';
import type { Blueprint } from './sim/blueprint';

const KEY = 'bay-one:saved';
const nameOf = (n: number): string => `Machine ${n}`;
const names = (s: Saved): string[] => s.all.map((k) => k.name);
const blocks = (n: number): Blueprint => ({ v: 3, parts: Array.from({ length: n }, (_, i) => ({ kind: 'block', at: [i, 0, 0], turn: 0 })), cables: [] });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});

it('keeps machines, the newest first, with their code and all', () => {
  const s = new Saved();
  for (const b of Object.values(examples)) expect(s.add(b, nameOf)).toBe(true);
  const again = new Saved();
  expect(again.all.map((k) => again.machine(k))).toEqual(Object.values(examples).reverse());
  expect(again.has(examples.frog)).toBe(true);
  expect(again.has(blocks(1))).toBe(false);
});

it('gives each the first free name', () => {
  const s = new Saved();
  for (let i = 1; i <= 3; i++) s.add(blocks(i), nameOf);
  s.change(s.all[1]!.id, { name: 'Bob' });
  s.add(blocks(4), nameOf);
  expect(names(s)).toEqual(['Machine 2', 'Machine 3', 'Bob', 'Machine 1']);
});

it('puts one that was deleted back where it was', () => {
  const s = new Saved();
  for (let i = 1; i <= 3; i++) s.add(blocks(i), nameOf);
  const { id, ...gone } = s.all[1]!;
  const at = s.remove(id)!;
  expect(names(s)).toEqual(['Machine 3', 'Machine 1']);
  s.insert(gone, at);
  expect(names(new Saved())).toEqual(['Machine 3', 'Machine 2', 'Machine 1']);
  expect(new Set(s.all.map((k) => k.id)).size).toBe(3);
  expect(s.remove(id)).toBe(null);
  expect(s.change(id, { name: 'Bob' })).toBe(false);
});

it('keeps what another tab did meanwhile', () => {
  const [one, other] = [new Saved(), new Saved()];
  one.add(blocks(1), nameOf);
  other.add(blocks(2), nameOf);
  one.change(one.all[0]!.id, { name: 'Bob' });
  expect(names(new Saved())).toEqual(['Machine 2', 'Bob']);
});

it('leaves alone what it can’t read', () => {
  const newer = { id: 7, name: 'From next year', link: 'AAAAA.9' };
  localStorage.setItem(KEY, JSON.stringify([newer, null, 5, { id: 1, name: 'One', link: toLink(blocks(1)) }]));
  const s = new Saved();
  expect(names(s)).toEqual(['One']);
  s.add(blocks(2), nameOf);
  s.remove(1);
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual([{ id: expect.any(Number), name: 'Machine 1', link: toLink(blocks(2)) }, newer, null, 5]);
});

it('says so when the browser won’t keep it, and has only what it kept', () => {
  const s = new Saved();
  s.add(blocks(1), nameOf);
  const full = localStorage;
  vi.stubGlobal('localStorage', { getItem: (k: string) => full.getItem(k), setItem: () => { throw new Error('full'); } });
  expect(s.add(blocks(2), nameOf)).toBe(false);
  expect(s.remove(s.all[0]!.id)).toBe(null);
  expect(names(s)).toEqual(['Machine 1']);
  vi.stubGlobal('localStorage', undefined);
  expect(new Saved().add(blocks(1), nameOf)).toBe(false);
});
