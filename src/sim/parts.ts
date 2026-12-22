// The parts catalogue: numbers only, no words. Units are SI, temperatures in °C.
// This is each part's outside, all the car ever sees (VISION.md § Parts).

export interface Chassis {
  mass: number;
  /** Distance between the axles. */
  wheelbase: number;
  /** Height of the frame's own weight above the axles. */
  height: number;
}

export interface Battery {
  mass: number;
  volts: number;
  /** Internal resistance: why a small battery sags under a heavy load. */
  ohms: number;
  /** Energy when full, in joules. */
  joules: number;
}

export interface Motor {
  mass: number;
  /** Newton-metres per amp, and also volts per rad/s of back-EMF: the same constant. */
  torquePerAmp: number;
  ohms: number;
  /** The winding burns out above this. */
  maxTemp: number;
}

export interface Wheels {
  /** One wheel. */
  mass: number;
  radius: number;
  grip: number;
}

export interface Heatsink {
  mass: number;
  /** Extra watts carried away per degree above the air. */
  cooling: number;
}

export const chassis = {
  light: { mass: 60, wheelbase: 1.45, height: 0.18 },
  long: { mass: 75, wheelbase: 1.95, height: 0.14 },
} satisfies Record<string, Chassis>;

export const batteries = {
  small: { mass: 14, volts: 36, ohms: 0.035, joules: 150_000 },
  medium: { mass: 30, volts: 48, ohms: 0.018, joules: 300_000 },
  large: { mass: 58, volts: 72, ohms: 0.012, joules: 900_000 },
} satisfies Record<string, Battery>;

export const motors = {
  small: { mass: 9, torquePerAmp: 0.09, ohms: 0.06, maxTemp: 140 },
  medium: { mass: 17, torquePerAmp: 0.12, ohms: 0.045, maxTemp: 150 },
  large: { mass: 50, torquePerAmp: 0.16, ohms: 0.032, maxTemp: 155 },
} satisfies Record<string, Motor>;

export const wheels = {
  road: { mass: 6, radius: 0.27, grip: 0.72 },
  trail: { mass: 9, radius: 0.31, grip: 0.95 },
  mud: { mass: 15, radius: 0.38, grip: 1.15 },
} satisfies Record<string, Wheels>;

export const heatsinks = {
  none: { mass: 0, cooling: 0 },
  fins: { mass: 5, cooling: 14 },
  tower: { mass: 14, cooling: 34 },
} satisfies Record<string, Heatsink>;

/** Where the battery is bolted, as a fraction of half the wheelbase from the middle. */
export const mounts = { front: 0.7, middle: 0, rear: -0.7 };

/** Motor turns per wheel turn. */
export const gear = { min: 3, max: 16, step: 0.5 };
