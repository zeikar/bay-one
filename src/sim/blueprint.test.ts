import { expect, it } from 'vitest';
import { car, frog, grabber, rover, sweeper, walker } from '../examples';
import type { Blueprint } from './blueprint';
import { nothing, parseBlueprint } from './blueprint';

it.each([['car', car], ['grabber', grabber], ['walker', walker], ['sweeper', sweeper], ['frog', frog], ['rover', rover], ['nothing', nothing]])('reads back what was saved: %s', (_, b) => {
  expect(parseBlueprint(JSON.stringify(b))).toEqual(b);
});

const with0 = (change: object): string => JSON.stringify({ ...car, parts: [{ ...car.parts[0], ...change }, ...car.parts.slice(1)] });
it.each<[string, string]>([
  ['not JSON', '{'],
  ['not a machine', '[]'],
  ['another version', JSON.stringify({ ...car, v: 2 })],
  ['a part that does not exist', with0({ kind: 'warp' })],
  ['a name every object has', with0({ kind: 'toString' })],
  ['a turn that does not exist', with0({ turn: 24 })],
  ['half a cell', with0({ at: [0.5, 3, 0] })],
  ['a part under the floor', with0({ at: [0, -1, 0] })],
  ['a part far outside the bay', with0({ at: [1e9, 3, 0] })],
  ['two parts in one cell', with0({ at: [0, 4, 0] })],
  ['too many parts', JSON.stringify({ ...car, parts: Array(1000).fill(car.parts[0]) })],
  ['too many cables', JSON.stringify({ ...car, cables: Array(1000).fill([1, 2]) })],
  ['a cable to nowhere', JSON.stringify({ ...car, cables: [[1, 99]] })],
  ['a cable on a plate', JSON.stringify({ ...car, cables: [[0, 1]] })],
  ['code that is no text', JSON.stringify({ ...car, code: 1 })],
  ['too much code', JSON.stringify({ ...car, code: 'x'.repeat(10_000) })],
  ['a cable to itself', JSON.stringify({ ...car, cables: [[1, 1]] })],
])('refuses %s', (_, json) => {
  expect(parseBlueprint(json)).toBeNull();
});

it('keeps one of a cable given twice', () => {
  const twice: Blueprint = { ...car, cables: [[1, 2], [2, 1]] };
  expect(parseBlueprint(JSON.stringify(twice))?.cables).toEqual([[1, 2]]);
});
