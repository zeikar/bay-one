import { settle } from './layout';
import { batteries, chassis, gear, heatsinks, loose, motors, wheels } from './parts';

/** A part bolted on somewhere (layout.ts says what `x` and `y` are). */
export type Placed = { x: number; y: number } & (
  | { part: 'battery'; size: keyof typeof batteries }
  | { part: 'motor'; size: keyof typeof motors }
  | { part: 'heatsink'; size: keyof typeof heatsinks }
);

/** A machine, as it is saved and shared. */
export interface Blueprint {
  v: 2;
  chassis: keyof typeof chassis;
  wheels: keyof typeof wheels;
  gear: number;
  /** How the batteries are joined when there is more than one. */
  wiring: 'parallel' | 'series';
  parts: Placed[];
}

export const firstCar: Blueprint = {
  v: 2,
  chassis: 'light',
  wheels: 'trail',
  gear: 4.5,
  wiring: 'parallel',
  parts: [
    { part: 'battery', size: 'small', x: 0, y: 0.045 },
    { part: 'motor', size: 'small', x: -0.4, y: 0.045 },
  ],
};

/** Far more than fit on a car; a link asking for more is not a car. */
const MOST_PARTS = 60;

function has(catalogue: object, id: unknown): id is string {
  return typeof id === 'string' && Object.hasOwn(catalogue, id);
}

function parsePart(raw: unknown): Placed | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { part, size, x, y } = raw as Record<string, unknown>;
  if (!has(loose, part) || !has(loose[part as keyof typeof loose], size)) return null;
  if (typeof x !== 'number' || typeof y !== 'number' || !(Math.abs(x) < 5 && y >= 0 && y < 20)) return null;
  return { part, size, x, y } as Placed;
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
  if (b.v !== 2 || !has(chassis, b.chassis) || !has(wheels, b.wheels)) return null;
  if (b.wiring !== 'parallel' && b.wiring !== 'series') return null;
  if (typeof b.gear !== 'number' || !(b.gear >= gear.min && b.gear <= gear.max)) return null;
  if (!Array.isArray(b.parts) || b.parts.length > MOST_PARTS) return null;
  const parts = b.parts.map(parsePart);
  if (parts.includes(null)) return null;
  const frame = b.chassis as Blueprint['chassis'];
  return {
    v: 2,
    chassis: frame,
    wheels: b.wheels as Blueprint['wheels'],
    gear: Math.round(b.gear / gear.step) * gear.step,
    wiring: b.wiring,
    // Nothing floats and nothing overlaps, whatever the link says.
    parts: settle(frame, parts as Placed[]),
  };
}
