// The parts catalogue: numbers only, no words. Units are SI, temperatures in °C.
// This is each part's outside, all the car ever sees (VISION.md § Parts).

/** Seen from the side, as the car is built and driven. */
export interface Size {
  w: number;
  h: number;
}

export interface Chassis {
  mass: number;
  /** Distance between the axles. */
  wheelbase: number;
  /** Height of the frame's own weight above the axles. */
  height: number;
}

export interface Battery extends Size {
  mass: number;
  volts: number;
  /** Internal resistance: why a small battery sags under a heavy load. */
  ohms: number;
  /** Energy when full, in joules. */
  joules: number;
}

export interface Motor extends Size {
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

export interface Heatsink extends Size {
  mass: number;
  /** Extra watts per degree above the air, carried away from the motors it touches. */
  cooling: number;
}

export const chassis = {
  light: { mass: 60, wheelbase: 1.45, height: 0.18 },
  long: { mass: 75, wheelbase: 1.95, height: 0.14 },
} satisfies Record<string, Chassis>;

export const batteries = {
  small: { w: 0.26, h: 0.24, mass: 14, volts: 36, ohms: 0.035, joules: 150_000 },
  medium: { w: 0.36, h: 0.29, mass: 30, volts: 48, ohms: 0.018, joules: 300_000 },
  large: { w: 0.5, h: 0.36, mass: 58, volts: 72, ohms: 0.012, joules: 900_000 },
} satisfies Record<string, Battery>;

export const motors = {
  small: { w: 0.22, h: 0.22, mass: 9, torquePerAmp: 0.09, ohms: 0.06, maxTemp: 140 },
  medium: { w: 0.29, h: 0.29, mass: 17, torquePerAmp: 0.12, ohms: 0.045, maxTemp: 150 },
  large: { w: 0.38, h: 0.38, mass: 50, torquePerAmp: 0.16, ohms: 0.032, maxTemp: 155 },
} satisfies Record<string, Motor>;

export const wheels = {
  road: { mass: 6, radius: 0.27, grip: 0.72 },
  trail: { mass: 9, radius: 0.31, grip: 0.95 },
  mud: { mass: 15, radius: 0.38, grip: 1.15 },
} satisfies Record<string, Wheels>;

export const heatsinks = {
  fins: { w: 0.24, h: 0.13, mass: 5, cooling: 14 },
  tower: { w: 0.24, h: 0.31, mass: 14, cooling: 34 },
} satisfies Record<string, Heatsink>;

/** The parts that go anywhere on the car, any number of times. */
export const loose = { battery: batteries, motor: motors, heatsink: heatsinks };

/** Motor turns per wheel turn. */
export const gear = { min: 3, max: 16, step: 0.5 };
