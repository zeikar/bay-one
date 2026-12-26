import type { Blueprint, Placed } from './sim/blueprint';
import type { Vec } from './sim/grid';
import { directions, same } from './sim/grid';

// Machines to take apart. Nothing in the simulation knows what any of them is.

const up = (y: Vec, spin = 0): number => directions.findIndex((d) => same(d, y)) * 4 + spin;
const LEFT: Vec = [0, 0, -1];
const RIGHT: Vec = [0, 0, 1];
const DOWN: Vec = [0, -1, 0];
const FRONT: Vec = [1, 0, 0];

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

// The way round the bench would put it, which is the same on either side.
const wheel = (at: Vec): Placed[] => [{ kind: 'wheel', at, turn: up(RIGHT) }];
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

/**
 * A long, slow car with an arm that lifts, and two jaws at the end of it. All three stay where they are left.
 * The blocks between the jaws stop a crate from going in too deep, where it would be held by its edges only.
 */
export const grabber: Blueprint = {
  v: 3,
  parts: [
    { kind: 'plate', at: [-2, 3, 0], turn: 0 },
    { kind: 'plate', at: [3, 3, 0], turn: 0 },
    { kind: 'battery', at: [-3, 4, 0], turn: 0 },
    { kind: 'lever', at: [-4, 4, -1], turn: 0, keys: 0, stays: false },
    { kind: 'lever', at: [-4, 4, 1], turn: 0, keys: 2, stays: false },
    { kind: 'lever', at: [-2, 4, -1], turn: 0, keys: 1, stays: false },
    { kind: 'lever', at: [-2, 4, 1], turn: 0, keys: 3, stays: false },
    ...[LEFT, RIGHT].flatMap((side) => [-4, 4].flatMap((x): Placed[] => [
      { kind: 'motor', at: [x, 3, side[2] * 2], turn: up(side), gear: 'strong', reversed: side === RIGHT },
      ...wheel([x, 3, side[2] * 3]),
    ])),
    { kind: 'block', at: [0, 4, 0], turn: 0 },
    { kind: 'motor', at: [0, 5, 0], turn: up(RIGHT), gear: 'holding', reversed: false },
    { kind: 'block', at: [0, 5, 1], turn: 0 },
    { kind: 'beam', at: [3, 5, 1], turn: 0 },
    { kind: 'beam', at: [6, 5, 0], turn: 1 },
    ...[LEFT, RIGHT].flatMap((side): Placed[] => [
      { kind: 'motor', at: [6, 4, side[2] * 2], turn: up(DOWN), gear: 'holding', reversed: side === RIGHT },
      { kind: 'beam', at: [8, 3, side[2] * 2], turn: 0 },
    ]),
    { kind: 'block', at: [6, 4, 0], turn: 0 },
    { kind: 'block', at: [7, 4, 0], turn: 0 },
  ],
  cables: [[2, 3], [2, 4], [2, 5], [2, 6], [3, 7], [3, 9], [4, 11], [4, 13], [5, 16], [6, 20], [6, 22]],
};

/** Four legs that push it off the ground, those behind a block longer so that it goes forward, and a tongue between its eyes. */
export const frog: Blueprint = {
  v: 3,
  parts: [
    { kind: 'plate', at: [0, 3, 0], turn: 1 },
    { kind: 'battery', at: [-2, 4, 0], turn: 0 },
    { kind: 'lever', at: [2, 4, -1], turn: 0, keys: 0, stays: false },
    { kind: 'lever', at: [2, 4, 1], turn: 0, keys: 2, stays: false },
    { kind: 'lever', at: [0, 4, 0], turn: 0, keys: 1, stays: false },
    { kind: 'piston', at: [1, 4, 0], turn: up(FRONT), reversed: false },
    { kind: 'beam', at: [2, 3, 0], turn: 1 },
    { kind: 'beam', at: [-2, 3, 0], turn: 1 },
    ...[LEFT, RIGHT].flatMap(([, , side]): Placed[] => [
      { kind: 'piston', at: [2, 4, side * 3], turn: up(DOWN), reversed: false },
      { kind: 'block', at: [-2, 3, side * 3], turn: 0 },
      { kind: 'piston', at: [-2, 4, side * 4], turn: up(DOWN), reversed: false },
      { kind: 'block', at: [-2, 2, side * 4], turn: 0 },
    ]),
  ],
  cables: [[1, 2], [1, 3], [1, 4], [4, 5], [2, 8], [2, 10], [3, 12], [3, 14]],
  code: 'while true do\n  hold("Q", "E")\n  wait(0.2)\n  hold("A", "D")\n  wait(0.6)\nend\n',
};

/**
 * A slow car that goes about by itself. One eye looks ahead, and one at either side, as far out as the wheels, looks
 * down for an edge. Every so often it turns round anyway, as it may hang on something that none of them sees. The last
 * looks down behind it, only for a drop too deep to back off, or the car couldn't get away from beside the ramp.
 */
export const rover: Blueprint = {
  v: 3,
  parts: [
    ...car.parts.map((p): Placed => (p.kind === 'motor' ? { ...p, gear: 'strong' } : p)),
    { kind: 'block', at: [3, 3, 0], turn: 0 },
    { kind: 'beam', at: [4, 3, 0], turn: 1 },
    { kind: 'eye', at: [4, 4, 0], turn: up(FRONT), number: 0, near: 1, clear: false },
    { kind: 'eye', at: [4, 3, -3], turn: up(DOWN), number: 1, near: 0, clear: true },
    { kind: 'eye', at: [4, 3, 3], turn: up(DOWN), number: 2, near: 0, clear: true },
    { kind: 'eye', at: [-3, 3, 0], turn: up(DOWN), number: 3, near: 1, clear: true },
  ],
  cables: car.cables,
  code: `while true do
  for i = 1, 200 do
    if look(1) < 1 or look(2) > 0.4 or look(3) > 0.4 then
      break
    end
    hold("Q", "E")
    wait(0.05)
  end
  for i = 1, 16 do
    if look(4) > 1 then
      break
    end
    hold("A", "D")
    wait(0.05)
  end
  hold("Q", "D")
  wait(0.7)
end
`,
};
