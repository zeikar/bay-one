import { expect, it } from 'vitest';
import { kinds } from '../sim/parts';
import { brick, ghost } from './bricks';

it.each(kinds)('can be drawn, and seen through before it is put on: %s', (kind) => {
  expect(brick({ kind }).root.children.length).toBeGreaterThan(0);
  expect(ghost({ kind, at: [0, 0, 0], turn: 0 }).children.length).toBeGreaterThan(0);
});
