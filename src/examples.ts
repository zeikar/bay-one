import type { Blueprint, Placed } from './sim/blueprint';
import type { Vec } from './sim/grid';
import { directions, same, turns } from './sim/grid';

// Machines to take apart. Nothing in the simulation knows what any of them is.

const up = (y: Vec, spin = 0): number => directions.findIndex((d) => same(d, y)) * 4 + spin;
const along = (x: Vec, y: Vec = [0, 1, 0]): number => turns.findIndex((t) => same(t.x, x) && same(t.y, y));
const LEFT: Vec = [0, 0, -1];
const RIGHT: Vec = [0, 0, 1];

/** A plate with a battery, two levers and four motors, the far side's reversed so that both push the same way. */
function chassis(tip: (at: Vec, side: Vec) => Placed[]): Blueprint {
  const parts: Placed[] = [
    { kind: 'plate', at: [0, 3, 0], turn: 0 },
    { kind: 'battery', at: [-1, 4, 0], turn: 0 },
    { kind: 'lever', at: [1, 4, -1], turn: 0, keys: 0, stays: false },
    { kind: 'lever', at: [1, 4, 1], turn: 0, keys: 2, stays: false },
  ];
  const cables: [number, number][] = [[1, 2], [1, 3]];
  for (const [side, lever] of [[LEFT, 2], [RIGHT, 3]] as const) {
    for (const x of [-2, 2]) {
      cables.push([lever, parts.length]);
      parts.push({ kind: 'motor', at: [x, 3, side[2] * 2], turn: up(side), gear: 'middle', reversed: side === RIGHT });
      parts.push(...tip([x, 3, side[2] * 3], side));
    }
  }
  return { v: 3, parts, cables };
}

const wheel = (at: Vec, side: Vec): Placed[] => [{ kind: 'wheel', at, turn: up(side) }];
export const car = chassis(wheel);

/** The same, on legs: three blocks across each shaft. Diagonal pairs start a quarter turn apart. */
export const walker = chassis((at, side) =>
  [-1, 0, 1].map((n): Placed => {
    const upright = (at[0] > 0) === (side === RIGHT);
    return { kind: 'block', at: upright ? [at[0], at[1] + n, at[2]] : [at[0] + n, at[1], at[2]], turn: 0 };
  }),
);

/** A car with a long arm on top that turns on its own lever. */
export const sweeper: Blueprint = {
  v: 3,
  parts: [
    ...car.parts,
    { kind: 'block', at: [2, 4, 0], turn: 0 },
    { kind: 'motor', at: [2, 5, 0], turn: 0, gear: 'middle', reversed: false },
    { kind: 'beam', at: [4, 6, 0], turn: 0 },
    { kind: 'lever', at: [-2, 4, 1], turn: 0, keys: 3, stays: true },
  ],
  cables: [...car.cables, [1, 15], [13, 15]],
};
export { along };
