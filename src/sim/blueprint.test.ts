import { expect, it } from 'vitest';
import { firstCar, parseBlueprint } from './blueprint';

it('reads back what it saved', () => {
  expect(parseBlueprint(JSON.stringify(firstCar))).toEqual(firstCar);
});

it.each([
  ['not JSON', '{'],
  ['not an object', 'null'],
  ['another version', JSON.stringify({ ...firstCar, v: 2 })],
  ['a part that does not exist', JSON.stringify({ ...firstCar, motor: 'warp' })],
  ['a name every object has', JSON.stringify({ ...firstCar, motor: 'toString' })],
  ['a missing part', JSON.stringify({ ...firstCar, wheels: undefined })],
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
