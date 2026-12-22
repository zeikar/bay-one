import { expect, it } from 'vitest';
import type { Placed } from './blueprint';
import { anyPlace, findPlace, placeBeside, settle, sizeOf } from './layout';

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

it('moves what no longer fits on a shorter car to the nearest place on it', () => {
  expect(settle('light', [at(motor, -1.05), at(battery, 0)])).toEqual([at(motor, -0.8), at(battery, 0)]);
});

it('never loses a part because the one under it was moved', () => {
  // The upper battery comes down where the lower one now is, a little to the side.
  const moved = settle('light', [at(battery, 0.2, 0.285), at(battery, 0.4)]);
  expect(moved).toHaveLength(2);
  expect(moved[1]).toEqual(at(battery, 0.4));
  expect(settle('light', moved)).toEqual(moved);
});

it('leaves a part off only when there is no room for it anywhere', () => {
  const parts: Placed[] = [];
  for (let next = anyPlace('light', parts, battery); next && parts.length < 200; next = anyPlace('light', parts, battery)) parts.push(next);
  expect(settle('light', [...parts, at(battery, 0)])).toHaveLength(parts.length);
  expect(Math.max(...parts.map((p) => p.y + sizeOf(battery).h))).toBeLessThanOrEqual(2);
});

it('moves a part sideways past what is in its way', () => {
  const inTheWay = at(battery, 0);
  expect(placeBeside('light', [], at(motor, -0.4), 1)).toEqual(at(motor, -0.35));
  expect(placeBeside('light', [inTheWay], at(motor, -0.25), 1)?.x).toBeGreaterThan(-0.25);
  expect(placeBeside('light', [], at(motor, 0.8), 1)).toBeNull();
});

it('never lets two parts share a place', () => {
  const [a, b] = settle('light', [at(battery, 0), at(battery, 0)]);
  expect(a).toEqual(at(battery, 0));
  expect(b).not.toEqual(a);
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
