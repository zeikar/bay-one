import type { Vec } from './grid';
import { add, key, rotate } from './grid';
import type { Gear, Kind } from './parts';
import { eye, gears, parts } from './parts';

export interface Placed {
  kind: Kind;
  /** The cell its own [0, 0, 0] sits in. y = 0 is on the floor. */
  at: Vec;
  /** Which of the 24 ways round (grid.ts). */
  turn: number;
  /** A motor's gear, and whether it or a piston runs backwards. */
  gear?: Gear;
  reversed?: boolean;
  /** A lever's pair of keys, and whether it stays where it is put. */
  keys?: number;
  stays?: boolean;
  /** An eye's number, from 0, which of `eye.near` it goes by, and whether it lets power through when there is nothing so near. */
  number?: number;
  near?: number;
  clear?: boolean;
}

/** A machine, as it is saved and shared. */
export interface Blueprint {
  v: 3;
  parts: Placed[];
  /** Pairs of places in `parts`. */
  cables: [number, number][];
  /** Lua that works its levers. Nothing here reads it. Left out when there is none. */
  code?: string;
}

export const nothing: Blueprint = { v: 3, parts: [], cables: [] };

/** In kilograms. */
export const weightOf = (b: Blueprint): number => b.parts.reduce((sum, p) => sum + parts[p.kind].mass, 0);

/** Pairs of keys a lever can answer to, one above the other on a keyboard: forwards, backwards. */
export const keyPairs = ['QA', 'WS', 'ED', 'RF'] as const;

/** How far from the middle of the bay a machine may reach, in cells. */
export const bay = { x: 11, y: 13, z: 9 };
export const MOST_PARTS = 150;
export const MOST_CABLES = 200;
/** In letters. */
export const MOST_CODE = 4000;

export const cellsOf = (p: Placed): Vec[] => parts[p.kind].cells.map((c) => add(p.at, rotate(p.turn, c)));

/** The part in each filled cell, by the cell's name. */
export function filled(all: readonly Placed[]): Map<string, number> {
  return new Map(all.flatMap((p, i) => cellsOf(p).map((c): [string, number] => [key(c), i])));
}

export const inBay = (c: Vec): boolean => Math.abs(c[0]) <= bay.x && c[1] >= 0 && c[1] <= bay.y && Math.abs(c[2]) <= bay.z;

const has = (o: object, id: unknown): boolean => typeof id === 'string' && Object.hasOwn(o, id);
const whole = (n: unknown, below: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < below;

function parsePart(raw: unknown): Placed | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { kind, at, turn, gear, reversed, keys, stays, number, near, clear } = raw as Record<string, unknown>;
  if (!has(parts, kind) || !whole(turn, 24)) return null;
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isInteger)) return null;
  const p: Placed = { kind: kind as Kind, at: [at[0], at[1], at[2]], turn };
  if (!cellsOf(p).every(inBay)) return null;
  if (p.kind === 'motor') return { ...p, gear: has(gears, gear) ? (gear as Gear) : 'middle', reversed: reversed === true };
  if (p.kind === 'piston') return { ...p, reversed: reversed === true };
  if (p.kind === 'lever') return { ...p, keys: whole(keys, keyPairs.length) ? keys : 0, stays: stays === true };
  if (p.kind === 'eye') return { ...p, number: whole(number, eye.numbers) ? number : 0, near: whole(near, eye.near.length) ? near : 0, clear: clear === true };
  return p;
}

/** Reads a blueprint someone else may have written. Null when it isn't one this version can build. */
export function parseBlueprint(json: string): Blueprint | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const b = raw as Record<string, unknown>;
  if (b.v !== 3 || !Array.isArray(b.parts) || !Array.isArray(b.cables) || b.parts.length > MOST_PARTS || b.cables.length > MOST_CABLES) return null;
  if (b.code !== undefined && (typeof b.code !== 'string' || b.code.length > MOST_CODE)) return null;
  const all = b.parts.map(parsePart);
  if (all.includes(null)) return null;
  const placed = all as Placed[];
  // Two parts in one cell would burst apart.
  if (filled(placed).size !== placed.reduce((sum, p) => sum + parts[p.kind].cells.length, 0)) return null;
  const cables = new Map<string, [number, number]>();
  for (const c of b.cables as unknown[]) {
    if (!Array.isArray(c) || !whole(c[0], placed.length) || !whole(c[1], placed.length) || c[0] === c[1]) return null;
    if (!c.every((i) => parts[placed[i as number]!.kind].wired)) return null;
    const pair: [number, number] = [Math.min(c[0], c[1]), Math.max(c[0], c[1])];
    cables.set(pair.join(), pair);
  }
  return { v: 3, parts: placed, cables: [...cables.values()], ...(b.code ? { code: (b.code as string).replace(/\r\n?/g, '\n') } : {}) };
}
