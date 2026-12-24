import type { Vec } from './grid';

// What is outside the bay. The garage door is at x = 0 and the road leads away along +x.

export const garage = { back: -7, left: -3, right: 2.6 };

/** [metres along, slope in degrees at the end of that stretch]. The slope blends between stretches. */
const stretches: [number, number][] = [
  [16, 0],
  [4, 12],
  [8, 12],
  [4, 22],
  [8, 22],
  [4, 32],
  [8, 32],
  [4, 0],
  [10, 0],
];
const STEP = 0.5;

/** The ground from the side: it is the same all the way across. */
export const profile: { x: number; y: number }[] = [{ x: -9, y: 0 }, { x: 0, y: 0 }];
{
  let [x, y, from] = [0, 0, 0];
  for (const [length, to] of stretches) {
    const steps = length / STEP;
    for (let i = 1; i <= steps; i++) {
      x += STEP;
      y += Math.tan(((from + ((to - from) * i) / steps) * Math.PI) / 180) * STEP;
      profile.push({ x, y });
    }
    from = to;
  }
}

/** Half the width of the ground. */
export const HALF_WIDTH = 9;

export function groundAt(x: number): number {
  const i = profile.findIndex((p) => p.x >= x);
  if (i <= 0) return i === 0 ? profile[0]!.y : profile.at(-1)!.y;
  const [a, b] = [profile[i - 1]!, profile[i]!];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

/** A box, as its size and its middle. */
export interface Box {
  size: Vec;
  at: Vec;
}

/** Where the road goes up to its gap, as the low edge, the length, height and width of the wedge. */
export const ramp = { x: 7, z: 0, length: 2.4, height: 0.7, width: 2.8 };

/** How wide the gap in the road can be, in metres. */
export const gaps = Array.from({ length: 19 }, (_, i) => Math.round(8 + i * 4) / 10);

/** Where the far side of the gap begins. */
export const farEdge = (gap: number): number => ramp.x + ramp.length + gap;

/** The far side of the gap: the road goes on level, and into the hill. */
export function farSide(gap: number): Box {
  const from = farEdge(gap);
  const i = profile.findIndex((p) => p.y >= ramp.height);
  const [a, b] = [profile[i - 1]!, profile[i]!];
  const to = a.x + ((b.x - a.x) * (ramp.height - a.y)) / (b.y - a.y);
  return { size: [to - from, ramp.height, ramp.width], at: [(from + to) / 2, ramp.height / 2, ramp.z] };
}

const benchZ = garage.left + 0.5;
/** The workbench at the back wall: its top, its cabinet and its leg. */
export const bench: { top: Box; cabinet: Box; leg: Box } = {
  top: { size: [1.9, 0.08, 0.7], at: [-1.55, 0.92, benchZ] },
  cabinet: { size: [0.6, 0.88, 0.6], at: [-0.95, 0.44, benchZ] },
  leg: { size: [0.08, 0.88, 0.6], at: [-2.42, 0.44, benchZ] },
};

/** Where each tree stands, and how big it is. Scattered by index, so the yard is the same every time. */
export const trees = Array.from({ length: 17 }, (_, i) => ({
  x: 4 + i * 3.7 + ((i * 7) % 5) * 0.4,
  z: -7 - ((i * 13) % 10) * 0.16,
  size: 0.7 + ((i * 5) % 7) * 0.12,
}));
/** A trunk's radius, how high it goes and how deep it is planted, for a tree of size 1 but for the depth. */
export const trunk = { radius: 0.09, height: 1.4, depth: 0.3 };

/** What holds up the board with the width of the gap, clear of the road. */
export const post: Box = { size: [0.07, 1.7, 0.07], at: [ramp.x + ramp.length - 0.3, 0.85, ramp.z - ramp.width / 2 - 0.7] };

export const crate = { size: 0.5, mass: 5 };
/** The middles of the crates: a stack for knocking over, and one by itself in front of the shelf. */
export const crates: Vec[] = [...[3, 2, 1].flatMap((count, row) =>
  Array.from({ length: count }, (_, i): Vec => [9, crate.size * (row + 0.5), -4 + (i - (count - 1) / 2) * (crate.size + 0.02)]),
), [4.5, crate.size / 2, -2.8]];

/** Somewhere to put a crate: a board held up at the back, so wheels go under it. */
export const shelf: Box[] = [
  { size: [1, 0.08, 1.3], at: [8.1, 0.76, -2.8] },
  { size: [0.08, 0.72, 1.3], at: [8.56, 0.36, -2.8] },
];

/** How high the bell can hang, as its rim above the road, in metres. */
export const heights = Array.from({ length: 7 }, (_, i) => Math.round(20 + i * 8) / 10);

/** How far the ball can be asked to fly, along the ground, in metres. */
export const distances = [1.5, 3, 4.5, 7, 10, 14, 18, 25, 35, 45];

/** What there is to do outside: each has its sizes, from the first to the hardest. */
export const places = { gap: gaps, bell: heights, ball: distances };
export type Place = keyof typeof places;

/** It hangs over the middle of the road, by a link from its top. `crown` is its radius up there. */
export const bell = { x: 4, z: 0, radius: 0.35, crown: 0.2, height: 0.6, link: 0.2, mass: 6, post: -2.2 };

/** What holds the bell: a post clear of the road, and a boom from it. */
export function gallows(rim: number): Box[] {
  const thick = 0.14;
  const top = rim + bell.height + bell.link;
  return [
    { size: [thick, top + thick, thick], at: [bell.x, (top + thick) / 2, bell.post] },
    { size: [thick, thick, Math.abs(bell.post - bell.z)], at: [bell.x, top + thick / 2, (bell.post + bell.z) / 2] },
  ];
}

/** It rests on a light tee in the middle of the road. */
export const ball = { x: 4, z: 0, radius: 0.4, mass: 1, bounce: 0.6, drag: 0.02 };
export const tee = { height: 0.2, radius: 0.08, mass: 0.5 };
