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

/** A wedge to jump off, as its low edge, its length, height and width. */
export const ramp = { x: 7, z: 4.5, length: 2.4, height: 0.7, width: 2 };

export const crate = { size: 0.5, mass: 5 };
/** The middles of the crates, stacked for knocking over. */
export const crates: Vec[] = [3, 2, 1].flatMap((count, row) =>
  Array.from({ length: count }, (_, i): Vec => [9, crate.size * (row + 0.5), -4 + (i - (count - 1) / 2) * (crate.size + 0.02)]),
);
