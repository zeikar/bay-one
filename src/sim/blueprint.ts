import { batteries, chassis, gear, heatsinks, motors, mounts, wheels } from './parts';

/** A machine, as it is saved and shared. */
export interface Blueprint {
  v: 1;
  chassis: keyof typeof chassis;
  battery: keyof typeof batteries;
  mount: keyof typeof mounts;
  motor: keyof typeof motors;
  gear: number;
  wheels: keyof typeof wheels;
  heatsink: keyof typeof heatsinks;
}

export const firstCar: Blueprint = {
  v: 1,
  chassis: 'light',
  battery: 'small',
  mount: 'middle',
  motor: 'small',
  gear: 4.5,
  wheels: 'trail',
  heatsink: 'none',
};

const catalogues = { chassis, battery: batteries, mount: mounts, motor: motors, wheels, heatsink: heatsinks };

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
  if (b.v !== 1) return null;
  for (const [part, catalogue] of Object.entries(catalogues)) {
    const id = b[part];
    if (typeof id !== 'string' || !Object.hasOwn(catalogue, id)) return null;
  }
  if (typeof b.gear !== 'number' || !(b.gear >= gear.min && b.gear <= gear.max)) return null;
  const { v, chassis: frame, battery, mount, motor, gear: ratio, wheels: tyres, heatsink } = b as unknown as Blueprint;
  const stepped = Math.round(ratio / gear.step) * gear.step;
  return { v, chassis: frame, battery, mount, motor, gear: stepped, wheels: tyres, heatsink };
}
