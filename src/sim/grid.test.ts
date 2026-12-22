import { expect, it } from 'vitest';
import type { Vec } from './grid';
import { cross, key, quaternionOf, rotate, same, spin, turns } from './grid';

it('has every way round once, and none mirrored', () => {
  expect(new Set(turns.map((t) => [t.x, t.y, t.z].map(key).join('|'))).size).toBe(24);
  for (const t of turns) expect(same(cross(t.x, t.y), t.z)).toBe(true);
});

it('draws a part the way round it is built', () => {
  const v: Vec = [1, 2, 3];
  turns.forEach((_, i) => {
    const drawn = spin(quaternionOf(i), v);
    rotate(i, v).forEach((n, axis) => expect(drawn[axis]).toBeCloseTo(n, 9));
  });
});
