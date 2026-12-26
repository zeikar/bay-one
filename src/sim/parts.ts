import type { Vec } from './grid';

/** Edge of one cell, in metres. */
export const CELL = 0.2;

/**
 * What a face does to whatever sits against it. Two solid faces hold each other fast, a turning face
 * lets the other side spin, a pushing face carries it straight out and back, and a blank face holds nothing.
 */
export type Face = 'solid' | 'turning' | 'pushing' | 'blank';

export interface Part {
  /** The cells it fills, around its own [0, 0, 0]. */
  cells: readonly Vec[];
  /** Kilograms. */
  mass: number;
  face: (cell: Vec, out: Vec) => Face;
  /** Takes a cable. */
  wired?: true;
}

const line = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const solid = (): Face => 'solid';
/** Holds nothing in front of its lens. */
const lens = (_: Vec, out: Vec): Face => (out[1] === 1 ? 'blank' : 'solid');
/** Turns whatever is on top of it. */
const spindle = (_: Vec, out: Vec): Face => (out[1] === 1 ? 'turning' : 'solid');

const catalogue = {
  block: { cells: [[0, 0, 0]], mass: 2, face: solid },
  beam: { cells: line(-2, 2).map((x): Vec => [x, 0, 0]), mass: 6, face: solid },
  plate: { cells: line(-1, 1).flatMap((z) => line(-2, 2).map((x): Vec => [x, 0, z])), mass: 14, face: solid },
  axle: { cells: [[0, 0, 0]], mass: 3, face: spindle },
  wheel: {
    cells: line(-1, 1).flatMap((z) => line(-1, 1).map((x): Vec => [x, 0, z])),
    mass: 6,
    // Only the hub, on both sides.
    face: (cell, out) => (out[1] !== 0 && cell[0] === 0 && cell[2] === 0 ? 'solid' : 'blank'),
  },
  motor: { cells: [[0, 0, 0]], mass: 9, face: spindle, wired: true },
  battery: { cells: [[0, 0, 0], [1, 0, 0]], mass: 14, face: solid, wired: true },
  lever: { cells: [[0, 0, 0]], mass: 2, face: solid, wired: true },
  piston: { cells: [[0, 0, 0], [0, 1, 0]], mass: 10, face: (cell, out) => (cell[1] === 1 && out[1] === 1 ? 'pushing' : 'solid'), wired: true },
  eye: { cells: [[0, 0, 0]], mass: 2, face: lens, wired: true },
} satisfies Record<string, Part>;

export type Kind = keyof typeof catalogue;
export const parts: Record<Kind, Part> = catalogue;
export const kinds = Object.keys(catalogue) as Kind[];

export const WHEEL_RADIUS = 1.5 * CELL;

/** Turns of the motor for one turn of its shaft. */
export const gears = { fast: 16, middle: 32, strong: 80, holding: 320 };
export type Gear = keyof typeof gears;
/** The gear that nothing but its own motor can turn, so without power it stays as it is. */
export const HOLDING: Gear = 'holding';

export const motor = {
  /** Newton metres per amp, and volts per radian a second. */
  strength: 0.09,
  ohms: 0.3,
  /** Newton metres that rubbing in the gears takes, for each turn of gearing. It holds light things still. */
  drag: 0.08,
  maxTemp: 140,
  /** Joules to warm the winding by one degree. Copper is a small share of a motor and heats long before its casing. */
  heatCapacity: 430,
  /** Watts carried away per degree above the air. */
  cooling: 4,
};
export const AIR_TEMP = 25;

/** A motor that turns a screw: strong and quick, and without power nothing can move it. It switches itself off at either end. */
export const piston = {
  /** How far its head goes, in metres. */
  stroke: 2 * CELL,
  /** Newtons per amp, and volts per metre a second. */
  strength: 9,
  ohms: 0.15,
  /** Newtons that rubbing takes. */
  drag: 40,
  /** Kilograms of the whole that go out with the head, and how thick that is, in metres. */
  headMass: 4,
  thick: 0.04,
};

/** Sees how far the nearest thing in front of its lens is, in metres. */
export const eye = {
  range: 5,
  /** How near that has to be to let power through, as the player picks it. */
  near: [0.5, 1, 2],
  /** So many can be told apart. */
  numbers: 4,
};

/** What lets power through or stops it: a lever by hand, an eye by what it sees. */
export const switches = (kind: Kind): boolean => kind === 'lever' || kind === 'eye';

/** What moves by itself once a cable feeds it, and can burn out. Both work alike: what one turns, the other pushes. */
export const driven = (kind: Kind): boolean => kind === 'motor' || kind === 'piston';

interface Geared {
  kind: Kind;
  gear?: Gear;
}
/** What a motor's shaft or a piston's head gets for each amp, and gives back in volts for each radian or metre a second. */
export const pullOf = ({ kind, gear = 'middle' }: Geared): number => (kind === 'piston' ? piston.strength : motor.strength * gears[gear]);
/** Rubbing inside, seen from there. */
export const rubOf = ({ kind, gear = 'middle' }: Geared): number => (kind === 'piston' ? piston.drag : motor.drag * gears[gear]);
export const ohmsOf = (kind: Kind): number => (kind === 'piston' ? piston : motor).ohms;
/** Whether it stays as it is without power. */
export const keepsStill = ({ kind, gear }: Geared): boolean => kind === 'piston' || gear === HOLDING;

export const battery = { volts: 36, ohms: 0.03, joules: 500_000 };
