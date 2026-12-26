import { expect, it } from 'vitest';
import { car, frog, grabber, rover, sweeper, walker } from './examples';
import { fromLink, toLink } from './link';
import type { Blueprint, Placed } from './sim/blueprint';
import { bay, keyPairs, MOST_CABLES, MOST_CODE, MOST_PARTS, nothing, parseBlueprint } from './sim/blueprint';
import type { Gear } from './sim/parts';
import { eye, gears, kinds } from './sim/parts';

const machines: [string, Blueprint][] = [['car', car], ['grabber', grabber], ['walker', walker], ['sweeper', sweeper], ['frog', frog], ['rover', rover], ['nothing', nothing]];

it.each(machines)('reads back a link, and one from before they were short: %s', (_, b) => {
  expect(fromLink(toLink(b))).toEqual(b);
  expect(fromLink(encodeURIComponent(JSON.stringify(b)))).toEqual(b);
});

it('has room for every part, all its choices, every way round and every corner of the bay', () => {
  const alone = (p: Placed): void => {
    const b = parseBlueprint(JSON.stringify({ v: 3, parts: [p], cables: [] }))!;
    expect(b).not.toBeNull();
    expect(fromLink(toLink(b))).toEqual(b);
  };
  for (const kind of kinds) for (let turn = 0; turn < 24; turn++) alone({ kind, at: [0, 5, 0], turn });
  for (const gear of Object.keys(gears) as Gear[]) for (const reversed of [true, false]) alone({ kind: 'motor', at: [0, 5, 0], turn: 0, gear, reversed });
  for (const reversed of [true, false]) alone({ kind: 'piston', at: [0, 5, 0], turn: 0, reversed });
  for (const keys of keyPairs.keys()) for (const stays of [true, false]) alone({ kind: 'lever', at: [0, 5, 0], turn: 0, keys, stays });
  for (const number of Array(eye.numbers).keys()) for (const near of eye.near.keys()) for (const clear of [true, false]) alone({ kind: 'eye', at: [0, 5, 0], turn: 0, number, near, clear });
  for (const x of [-bay.x, bay.x]) for (const y of [0, bay.y]) for (const z of [-bay.z, bay.z]) alone({ kind: 'block', at: [x, y, z], turn: 0 });
});

it('keeps the biggest machine short, in letters no app has to change', () => {
  const parts = Array.from({ length: MOST_PARTS }, (_, i): Placed => ({ kind: 'lever', at: [(i % 15) - 7, Math.floor(i / 15), 0], turn: 0, keys: 3, stays: true }));
  const cables = Array.from({ length: MOST_PARTS }, (_, a) => Array.from({ length: a }, (_, b): [number, number] => [b, a])).flat().slice(-MOST_CABLES);
  const big: Blueprint = { v: 3, parts, cables };
  expect(fromLink(toLink(big))).toEqual(big);
  expect(toLink(big).length).toBeLessThan(1400);
  expect(toLink(big)).toMatch(/^[\w.-]+$/);
});

it('carries code, in any letters, and never drops it when it is cut short', () => {
  for (const code of ['x', 'hi', 'abc', frog.code!, '-- 개구리 🐸\nhold("Q")\n', '\uFEFFx', 'y'.repeat(MOST_CODE)]) {
    const b: Blueprint = { ...car, code };
    const link = toLink(b);
    expect(fromLink(link)).toEqual(b);
    expect(fromLink(encodeURIComponent(JSON.stringify(b)))).toEqual(b);
    expect(link).toMatch(/^[\w.-]+$/);
    for (let n = 0; n < Math.min(link.length, 400); n++) expect(fromLink(link.slice(0, n)), String(n)).toBeNull();
  }
  const [parts, cables] = toLink(car).split('.');
  for (const bad of ['L', 'LA', 'L!!!!', 'L____', 'AAAA', '']) expect(fromLink(`${parts}.${cables}.${bad}.3`), bad).toBeNull();
  expect(fromLink(toLink({ ...car, code: 'y'.repeat(MOST_CODE + 1) }))).toBeNull();
});

it('refuses a link that was cut short or made up', () => {
  const link = toLink(car);
  for (let n = 0; n < link.length; n++) expect(fromLink(link.slice(0, n)), String(n)).toBeNull();
  for (const bad of [`${link}.`, `${link}3`, `!${link}`, '%', '%E0%A4%A', '..3x', `${'_'.repeat(5)}..3`, 'toString..3', link.replace('.', '.AAA')]) expect(fromLink(bad), bad).toBeNull();
});
