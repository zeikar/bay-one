import { expect, it } from 'vitest';
import type { Placed } from './blueprint';
import { anyPlace, findPlace, settle, sizeOf } from './layout';

const battery = { part: 'battery', size: 'small' } as const;
const motor = { part: 'motor', size: 'small' } as const;
const at = (part: typeof battery | typeof motor, x: number, y = 0.045): Placed => ({ ...part, x, y });

it('stands a part on the floor near the pointer', () => {
  expect(findPlace('light', [], motor, -0.41, 0.1)).toEqual(at(motor, -0.4));
});

it('stacks a part on another when pointed above it', () => {
  const under = at(battery, 0.4);
  expect(findPlace('light', [under], motor, 0.4, 0.3)).toEqual(at(motor, 0.4, 0.045 + sizeOf(battery).h));
});

it('puts a part on the roof, but never through it', () => {
  expect(findPlace('light', [], motor, -0.1, 1)?.y).toBe(0.96);
  const tall = [at(battery, 0), at(battery, 0, 0.285), at(battery, 0, 0.525)];
  expect(findPlace('light', tall, battery, 0, 0.8)?.y).not.toBe(0.765);
});

it('has no place away from the car', () => {
  expect(findPlace('light', [], motor, 2, 0.1)).toBeNull();
  expect(findPlace('light', [], motor, 0, 2)).toBeNull();
});

it('lets a stack drop when what it stood on goes', () => {
  expect(settle('light', [at(motor, 0.4, 0.285)])).toEqual([at(motor, 0.4)]);
});

it('leaves a car that already stands exactly as it is', () => {
  const car = [at(motor, 0.4, 0.285), at(battery, 0.4), at(motor, -0.4), at(battery, 0, 0.96)];
  expect(settle('light', car)).toEqual(car);
});

it('leaves off what no longer fits on a shorter car', () => {
  expect(settle('light', [at(motor, -1.05), at(battery, 0)])).toEqual([at(battery, 0)]);
});

it('keeps two of the same part in the same place from becoming one on top of the other or both', () => {
  expect(settle('light', [at(battery, 0), at(battery, 0)])).toHaveLength(1);
});

it('puts a heatsink nobody has placed on a motor that has none', () => {
  const parts = [at(battery, 0), at(motor, -0.4)];
  expect(anyPlace('light', parts, { part: 'heatsink', size: 'fins' })).toEqual({ part: 'heatsink', size: 'fins', x: -0.4, y: 0.265 });
});

it('runs out of places in the end, without ever overlapping', () => {
  const parts: Placed[] = [];
  for (let i = 0; i < 40; i++) {
    const next = anyPlace('light', parts, battery);
    if (next) parts.push(next);
  }
  expect(parts.length).toBeGreaterThan(8);
  expect(settle('light', parts)).toEqual(parts);
});
