import type { Placed } from './blueprint';
import { cellsOf, filled, inBay } from './blueprint';
import type { Vec } from './grid';
import { add, directions, dot, key, rotate, same, scale, sub, turns } from './grid';
import type { Face, Kind } from './parts';
import { parts } from './parts';

/** The first part stands here, on the work stand, with room below it for wheels. */
export const STAND: Vec = [0, 3, 0];

/** What a part's face at `cell` (in the bay) does, looking `out` of it. */
export function faceOf(p: Placed, cell: Vec, out: Vec): Face {
  const { x, y, z } = turns[p.turn]!;
  const local = (v: Vec): Vec => [x, y, z].map((axis) => axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2] + 0) as unknown as Vec;
  return parts[p.kind].face(local(sub(cell, p.at)), local(out));
}

export interface Contact {
  /** Places in the list of parts. */
  a: number;
  b: number;
  /** The cell of `a` and the way from it to `b`. */
  cell: Vec;
  out: Vec;
  /** Whose turning end this is: one of the two, both when two ends meet, or neither when they hold fast. */
  turners: number[];
  /** And whose pushing end. */
  pushers: number[];
}

/** Every pair of faces that hold each other. */
export function contacts(all: readonly Placed[]): Contact[] {
  const at = filled(all);
  const found: Contact[] = [];
  all.forEach((p, a) => {
    for (const cell of cellsOf(p)) {
      for (const out of directions) {
        const b = at.get(key(add(cell, out)));
        if (b === undefined || b <= a) continue;
        const mine = faceOf(p, cell, out);
        const theirs = faceOf(all[b]!, add(cell, out), scale(out, -1));
        if (mine === 'blank' || theirs === 'blank') continue;
        const whose = (face: Face): number[] => [...(mine === face ? [a] : []), ...(theirs === face ? [b] : [])];
        found.push({ a, b, cell, out, turners: whose('turning'), pushers: whose('pushing') });
      }
    }
  });
  return found;
}

const UP: Vec = [0, 1, 0];

/** Every face that would hold a part there, as the spot it was put on. Ends that turn or push come last. */
function holds(all: readonly Placed[], p: Placed, at = filled(all)): Spot[] {
  const fast: Spot[] = [];
  const loose: Spot[] = [];
  const stand = standFree(at);
  for (const cell of cellsOf(p)) {
    for (const out of directions) {
      const from = sub(cell, out);
      const part = at.get(key(from));
      if (part === undefined) {
        if (same(out, UP) && (cell[1] === 0 || (stand && same(cell, STAND)))) fast.push({ cell, out, part: null });
        continue;
      }
      const faces = [faceOf(p, cell, scale(out, -1)), faceOf(all[part]!, from, out)];
      if (!faces.includes('blank')) (faces.every((f) => f === 'solid') ? fast : loose).push({ cell, out, part });
    }
  }
  return [...fast, ...loose];
}

/** Whether a part can go there: in the bay, in nobody's way, and held by something. */
export function canStand(all: readonly Placed[], p: Placed, at = filled(all)): boolean {
  return cellsOf(p).every((c) => inBay(c) && !at.has(key(c))) && holds(all, p, at).length > 0;
}

/** Which way round a part most likely goes against a face. Lower comes first. */
function rank(kind: Kind, turn: number, out: Vec): number {
  const { x, y } = turns[turn]!;
  const along = (v: Vec, w: Vec): boolean => same(v, w) || same(v, scale(w, -1));
  if (kind === 'motor' || kind === 'axle' || kind === 'piston') return same(y, out) ? 0 : same(y, scale(out, -1)) ? 2 : 1;
  // Away from what holds it, or down at the ground.
  if (kind === 'eye') return same(y, out) ? 0 : same(y, scale(UP, -1)) ? 1 : 2;
  if (kind === 'wheel') return along(y, out) ? 0 : 1;
  if (kind === 'plate') return (along(y, UP) ? 0 : 2) + (along(x, [1, 0, 0]) ? 0 : 1);
  if (kind === 'beam') return along(x, out[1] === 0 ? out : [1, 0, 0]) ? 0 : 1;
  return (same(y, UP) ? 0 : 2) + (along(x, [1, 0, 0]) ? 0 : 1);
}

/** The corner of a part nearest the start of every axis. */
const lowest = (p: Placed): Vec => [0, 1, 2].map((i) => Math.min(...cellsOf(p).map((c) => c[i]!))) as unknown as Vec;

/** Two turns that make the same part look and act the same count as one. */
function shapeOf(kind: Kind, turn: number): string {
  // A lever's knob shows which way is up, though its faces are all alike.
  if (kind === 'lever') return key(turns[turn]!.y);
  const p: Placed = { kind, at: [0, 0, 0], turn };
  const low = lowest(p);
  return cellsOf(p)
    .map((c) => `${key(sub(c, low))}:${directions.map((d) => faceOf(p, c, d)[0]).join('')}`)
    .sort()
    .join('|');
}

const waysRound = new Map<Kind, number[]>();
function distinctTurns(kind: Kind): number[] {
  let ways = waysRound.get(kind);
  if (!ways) {
    const seen = new Set<string>();
    ways = turns.map((_, i) => i).filter((i) => {
      const shape = shapeOf(kind, i);
      return !seen.has(shape) && seen.add(shape);
    });
    waysRound.set(kind, ways);
  }
  return ways;
}

/**
 * Motors that face opposite ways have to run opposite ways for what they turn to go the same way round.
 * So one of each two is put on reversed, and wheels on both sides of a machine drive it forwards.
 */
const facesBack = (turn: number): boolean => {
  const [x, y, z] = rotate(turn, UP);
  return x - y + z > 0;
};

/**
 * A part of the machine put where `to` is, with its own settings. `was` is what `waysToPlace` made of it where
 * it stood: a motor the player had put on reversed stays the other way from how it would be put on.
 */
export function movedTo(p: Placed, was: Placed | null, { at, turn, reversed }: Placed): Placed {
  return { ...p, at, turn, ...(p.kind === 'motor' && was && { reversed: (p.reversed ?? false) !== (was.reversed !== reversed) }) };
}

/**
 * Every way `kind` can go into `cell`, held on the side that `out` points away from: the ways round,
 * likeliest first, and for each the places it can slide along to, held nearest its middle first.
 */
export function waysToPlace(all: readonly Placed[], kind: Kind, cell: Vec, out: Vec): Placed[][] {
  const at = filled(all);
  const back = scale(out, -1);
  const reach = (c: Vec): number => Math.abs(c[0]) + Math.abs(c[1]) + Math.abs(c[2]);
  const cells = [...parts[kind].cells].sort((a, b) => reach(a) - reach(b));
  // Held by its steel end, a motor turns its own casing and what is on that, so the other way round.
  const motor = (p: Placed): Placed => ({ ...p, gear: 'middle', reversed: facesBack(p.turn) !== (faceOf(p, cell, back) === 'turning') });
  return [...distinctTurns(kind)]
    .sort((a, b) => rank(kind, a, out) - rank(kind, b, out) || a - b)
    .map((turn) =>
      cells
        .map((c): Placed => ({ kind, at: sub(cell, rotate(turn, c)), turn }))
        .filter((p) => faceOf(p, cell, back) !== 'blank' && canStand(all, p, at))
        .map((p) => (kind === 'motor' ? motor(p) : kind === 'piston' ? { ...p, reversed: false } : kind === 'lever' ? { ...p, keys: 0, stays: false } : kind === 'eye' ? { ...p, number: 0, near: 0, clear: false } : p)),
    )
    .filter((places) => places.length > 0);
}

/** A spot, and which of the ways to place a part there. */
export interface Way {
  spot: Spot;
  way: number;
  slide: number;
}

/** How a part that is already on could have been put there, for each face that holds it. `rest` is everything else. */
export function waysFor(rest: readonly Placed[], p: Placed): Way[] {
  const look = (o: Placed): string => shapeOf(o.kind, o.turn) + key(lowest(o));
  const mine = look(p);
  return holds(rest, p).flatMap((spot) => {
    const ways = waysToPlace(rest, p.kind, spot.cell, spot.out);
    const way = ways.findIndex((places) => places.some((o) => look(o) === mine));
    return way < 0 ? [] : [{ spot, way, slide: ways[way]!.findIndex((o) => look(o) === mine) }];
  });
}

/** A face pointed at: the empty cell in front of it and the way it looks. */
export interface Spot {
  cell: Vec;
  out: Vec;
  /** Whose face it is, or null for the floor and the stand. */
  part: number | null;
}

const EDGE = 0.5;
/** A little less than a wheel's own, so that a click between two treads goes past it. In cells. */
const WHEEL_REACH = 1.4;

/** Whether a line of sight meets a wheel, and not only a corner of the cells it fills. */
function meetsWheel({ at, turn }: Placed, from: Vec, way: Vec): boolean {
  const axle = turns[turn]!.y;
  const start = sub(from, at);
  const [height, climb] = [dot(start, axle), dot(way, axle)];
  const [off, across] = [sub(start, scale(axle, height)), sub(way, scale(axle, climb))];
  // Between its two flat sides, where the line comes nearest to the axle.
  const sides = Math.abs(climb) < 1e-9 ? [-Infinity, Infinity] : [(-EDGE - height) / climb, (EDGE - height) / climb];
  const speed = dot(across, across);
  const nearest = Math.min(Math.max(speed < 1e-9 ? 0 : -dot(off, across) / speed, Math.min(...sides)), Math.max(...sides));
  const there = add(off, scale(across, nearest));
  return dot(there, there) <= WHEEL_REACH ** 2;
}

/** Whether the face behind a spot holds anything at all, room or not. */
export function gripsAt(all: readonly Placed[], { cell, out, part }: Spot): boolean {
  return part === null || faceOf(all[part]!, sub(cell, out), out) !== 'blank';
}

/** The first face a line of sight meets. Both ends are in cells, with whole numbers at the middle of a cell. */
export function pick(all: readonly Placed[], from: Vec, way: Vec): Spot | null {
  let nearest = Infinity;
  let spot: Spot | null = null;
  const tryBox = (cell: Vec, part: number | null): void => {
    let [near, far] = [-Infinity, Infinity];
    let out: Vec = [0, 1, 0];
    for (const i of [0, 1, 2] as const) {
      if (Math.abs(way[i]) < 1e-9) {
        if (Math.abs(from[i] - cell[i]) > EDGE) return;
        continue;
      }
      const side = way[i] > 0 ? -1 : 1;
      const enter = (cell[i] + side * EDGE - from[i]) / way[i];
      const leave = (cell[i] - side * EDGE - from[i]) / way[i];
      if (enter > near) {
        near = enter;
        out = [0, 1, 2].map((n) => (n === i ? side : 0)) as unknown as Vec;
      }
      far = Math.min(far, leave);
    }
    if (near > far || near < 0 || near >= nearest) return;
    nearest = near;
    spot = { cell: add(cell, out), out, part };
  };
  all.forEach((p, i) => {
    if (p.kind !== 'wheel' || meetsWheel(p, from, way)) cellsOf(p).forEach((c) => tryBox(c, i));
  });
  const at = filled(all);
  if (standFree(at) && !at.has(key(STAND))) for (let y = 0; y < STAND[1]; y++) tryBox([STAND[0], y, STAND[2]], null);
  // Anywhere on the stand means on top of it.
  if (spot && (spot as Spot).part === null) spot = { cell: STAND, out: [0, 1, 0], part: null };
  const floor = (-EDGE - from[1]) / way[1];
  if (way[1] < 0 && floor > 0 && floor < nearest) {
    const cell: Vec = [Math.round(from[0] + way[0] * floor), 0, Math.round(from[2] + way[2] * floor)];
    if (inBay(cell)) return { cell, out: [0, 1, 0], part: null };
  }
  return spot;
}

/** The stand is folded away once anything is where it stood. */
export function standFree(at: ReadonlyMap<string, number>): boolean {
  for (let y = 0; y < STAND[1]; y++) if (at.has(key([STAND[0], y, STAND[2]]))) return false;
  return true;
}

/** Every bare face something could be put on, in a steady order. */
export function openFaces(all: readonly Placed[]): Spot[] {
  if (all.length === 0) return [{ cell: STAND, out: [0, 1, 0], part: null }];
  const at = filled(all);
  return all.flatMap((p, part) =>
    cellsOf(p).flatMap((c) =>
      directions
        .map((out) => ({ cell: add(c, out), out, part }))
        .filter((s) => inBay(s.cell) && !at.has(key(s.cell)) && faceOf(p, c, s.out) !== 'blank'),
    ),
  );
}
