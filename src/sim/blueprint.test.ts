import { expect, it } from 'vitest';
import { firstCar, parseBlueprint } from './blueprint';

it('reads back what it saved', () => {
  expect(parseBlueprint(JSON.stringify(firstCar))).toEqual(firstCar);
});

it.each([
  ['not JSON', '{'],
  ['not an object', 'null'],
  ['another version', JSON.stringify({ ...firstCar, v: 1 })],
  ['a part that does not exist', JSON.stringify({ ...firstCar, parts: [{ part: 'warp', size: 'small', x: 0, y: 0 }] })],
  ['a name every object has', JSON.stringify({ ...firstCar, parts: [{ part: 'motor', size: 'toString', x: 0, y: 0 }] })],
  ['a part that is nowhere', JSON.stringify({ ...firstCar, parts: [{ part: 'motor', size: 'small', x: null, y: 0 }] })],
  ['more parts than any car', JSON.stringify({ ...firstCar, parts: Array(1000).fill(firstCar.parts[0]) })],
  ['no parts list', JSON.stringify({ ...firstCar, parts: undefined })],
  ['missing wheels', JSON.stringify({ ...firstCar, wheels: undefined })],
  ['a gear out of range', JSON.stringify({ ...firstCar, gear: 100 })],
  ['a gear that is not a number', JSON.stringify({ ...firstCar, gear: '8' })],
])('turns away %s', (_, json) => {
  expect(parseBlueprint(json)).toBeNull();
});

it('drops anything it does not know', () => {
  expect(parseBlueprint(JSON.stringify({ ...firstCar, note: 'hi' }))).toEqual(firstCar);
});

it('moves a gear between two notches to the nearest one', () => {
  expect(parseBlueprint(JSON.stringify({ ...firstCar, gear: 4.3333 }))?.gear).toBe(4.5);
});

it('sets down whatever a link leaves in the air', () => {
  const floating = { part: 'motor', size: 'small', x: 0.4, y: 0.5 };
  expect(parseBlueprint(JSON.stringify({ ...firstCar, parts: [floating] }))?.parts).toEqual([{ ...floating, y: 0.045 }]);
});
