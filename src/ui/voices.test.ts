import { expect, it } from 'vitest';
import { car, walker } from '../examples';
import { plug, takeOff } from '../sim/edit';
import { change } from './voices';

it('has a sound for what changes on the bench, and none for a setting', () => {
  const last = car.parts.length - 1;
  const less = takeOff(car, last);
  const unplugged = plug(car, 1, 2);
  expect(change(car, less)).toBe('off');
  expect(change(less, car)).toBe('on');
  expect(change(car, { ...car, parts: car.parts.map((p, i) => (i === last ? { ...p, turn: 0 } : p)) })).toBe('on');
  expect(change(car, walker)).toBe('on');
  expect(change(car, unplugged)).toBe('unplugged');
  expect(change(unplugged, car)).toBe('plugged');
  expect(change(car, { ...car, parts: car.parts.map((p) => (p.kind === 'motor' ? { ...p, gear: 'fast' } : p)) })).toBe(null);
});
