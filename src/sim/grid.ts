// Everything is built on one cubic grid. A cell is named by three whole numbers.

export type Vec = readonly [number, number, number];

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const same = (a: Vec, b: Vec): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
export const key = (a: Vec): string => a.join();

export const directions: readonly Vec[] = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/** Where a part's own x, y and z point once it is turned. */
export interface Turn {
  x: Vec;
  y: Vec;
  z: Vec;
}

/** The 24 ways to put a cube in its cell: six ways up, four spins each. A turn is saved as its place in this list. */
export const turns: readonly Turn[] = directions.flatMap((y) => {
  let x: Vec = y[0] === 0 ? [1, 0, 0] : [0, 0, 1];
  return [0, 1, 2, 3].map(() => {
    const turn = { x, y, z: cross(x, y) };
    x = turn.z;
    return turn;
  });
});

export function rotate(turn: number, v: Vec): Vec {
  const { x, y, z } = turns[turn]!;
  // Adding zero turns -0 into 0, which would otherwise be a different cell name.
  return add(add(scale(x, v[0]), scale(y, v[1])), add(scale(z, v[2]), [0, 0, 0])).map((n) => n + 0) as unknown as Vec;
}

export type Quat = { x: number; y: number; z: number; w: number };

export function quaternionOf(turn: number): Quat {
  const { x, y, z } = turns[turn]!;
  // The largest of the four is never near zero, so dividing by it is safe.
  const t = [1 + x[0] + y[1] + z[2], 1 + x[0] - y[1] - z[2], 1 - x[0] + y[1] - z[2], 1 - x[0] - y[1] + z[2]];
  const i = t.indexOf(Math.max(...t));
  const s = 0.5 / Math.sqrt(t[i]!);
  const [a, b, c] = [y[2] - z[1], z[0] - x[2], x[1] - y[0]];
  const [d, e, f] = [x[1] + y[0], x[2] + z[0], y[2] + z[1]];
  const big = t[i]! * s;
  if (i === 0) return { w: big, x: a * s, y: b * s, z: c * s };
  if (i === 1) return { w: a * s, x: big, y: d * s, z: e * s };
  if (i === 2) return { w: b * s, x: d * s, y: big, z: f * s };
  return { w: c * s, x: e * s, y: f * s, z: big };
}

export function spin(q: Quat, v: Vec): Vec {
  const u: Vec = [q.x, q.y, q.z];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q.w)), cross(u, t));
}
