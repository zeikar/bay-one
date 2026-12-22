import type { Blueprint, Placed } from './blueprint';
import { sizeOf, touching } from './layout';
import type { Motor, Size } from './parts';
import { batteries, chassis, heatsinks, motors, wheels } from './parts';

export const GRAVITY = 9.81;
export const AIR_TEMP = 25;
/** Share of a motor's torque that survives the gears. */
const GEAR_EFFICIENCY = 0.88;
/** Every motor brings its own gears. */
export const GEAR_MASS = 6;
/** Copper is about an eighth of a motor's weight and heats long before the casing does. */
const WINDING_HEAT_PER_KG = 385 / 8;
/** Cooling through the casing alone, in watts per degree per kg of motor. */
const CASING_COOLING = 0.35;
const ROTOR_INERTIA_PER_KG = 0.0004;

export type Axle = 'rear' | 'front';

/** A motor turns the wheels it is nearer to. */
export const axleOf = (motor: Pick<Placed, 'x'>): Axle => (motor.x > 0 ? 'front' : 'rear');

export interface FittedMotor extends Motor {
  axle: Axle;
  /** Joules to warm the winding by one degree. */
  heatCapacity: number;
  /** Watts carried away per degree above the air. */
  coolingRate: number;
}

/** All the batteries as the motors see them: one. */
export interface Supply {
  volts: number;
  ohms: number;
  joules: number;
}

/** Everything the run needs to know about a built car. Positions are from the middle of the axle line. */
export interface Car {
  supply: Supply | null;
  motors: FittedMotor[];
  ratio: number;
  wheelbase: number;
  wheelRadius: number;
  wheelMass: number;
  grip: number;
  /** Everything but the wheels. */
  bodyMass: number;
  bodyCentre: { x: number; y: number };
  bodyInertia: number;
  totalMass: number;
  /** The rotors' own inertia as each axle feels it through the gears. */
  rotorInertia: Record<Axle, number>;
  /** The outside of every part, so what sticks out hits the ground. */
  boxes: (Size & { x: number; y: number })[];
}

function massOf(p: Placed): number {
  if (p.part === 'battery') return batteries[p.size].mass;
  if (p.part === 'motor') return motors[p.size].mass + GEAR_MASS;
  return heatsinks[p.size].mass;
}

function joinBatteries(b: Blueprint): Supply | null {
  const all = b.parts.filter((p) => p.part === 'battery').map((p) => batteries[p.size]);
  if (all.length === 0) return null;
  const joules = all.reduce((sum, a) => sum + a.joules, 0);
  if (b.wiring === 'series') {
    return { volts: all.reduce((sum, a) => sum + a.volts, 0), ohms: all.reduce((sum, a) => sum + a.ohms, 0), joules };
  }
  // Side by side, the ones that give current more easily count for more.
  const ease = all.reduce((sum, a) => sum + 1 / a.ohms, 0);
  return { volts: all.reduce((sum, a) => sum + a.volts / a.ohms, 0) / ease, ohms: 1 / ease, joules };
}

export function buildCar(b: Blueprint): Car {
  const frame = chassis[b.chassis];
  const wheel = wheels[b.wheels];

  const loads = b.parts.map((p) => {
    const { w, h } = sizeOf(p);
    return { mass: massOf(p), x: p.x, y: p.y + h / 2, w, h };
  });
  loads.push({ mass: frame.mass, x: 0, y: frame.height, w: frame.wheelbase, h: 0 });
  const bodyMass = loads.reduce((sum, l) => sum + l.mass, 0);
  const centre = {
    x: loads.reduce((sum, l) => sum + l.mass * l.x, 0) / bodyMass,
    y: loads.reduce((sum, l) => sum + l.mass * l.y, 0) / bodyMass,
  };
  const bodyInertia = loads.reduce((sum, l) => sum + l.mass * ((l.w ** 2 + l.h ** 2) / 12 + (l.x - centre.x) ** 2 + (l.y - centre.y) ** 2), 0);

  const placedMotors = b.parts.filter((p) => p.part === 'motor');
  const cooling = new Map<Placed, number>();
  for (const sink of b.parts) {
    if (sink.part !== 'heatsink') continue;
    const cooled = placedMotors.filter((m) => touching(sink, m));
    for (const m of cooled) cooling.set(m, (cooling.get(m) ?? 0) + heatsinks[sink.size].cooling / cooled.length);
  }
  const rotorInertia = { rear: 0, front: 0 };
  const fitted = placedMotors.map((p): FittedMotor => {
    const motor = motors[p.size];
    const axle = axleOf(p);
    rotorInertia[axle] += motor.mass * ROTOR_INERTIA_PER_KG * b.gear ** 2;
    return { ...motor, axle, heatCapacity: motor.mass * WINDING_HEAT_PER_KG, coolingRate: motor.mass * CASING_COOLING + (cooling.get(p) ?? 0) };
  });

  return {
    supply: joinBatteries(b),
    motors: fitted,
    ratio: b.gear,
    wheelbase: frame.wheelbase,
    wheelRadius: wheel.radius,
    wheelMass: wheel.mass,
    grip: wheel.grip,
    bodyMass,
    bodyCentre: centre,
    bodyInertia,
    totalMass: bodyMass + wheel.mass * 4,
    rotorInertia,
    boxes: b.parts.map((p) => ({ x: p.x, y: p.y, ...sizeOf(p) })),
  };
}

/**
 * Amps through each motor with the pedal down and the axles turning at `speeds` rad/s. The motors
 * share the batteries, so one drawing hard leaves less for the others. A burnt motor draws nothing.
 */
export function drive(car: Car, speeds: Record<Axle, number>, burnt: boolean[] = []): number[] {
  const { supply } = car;
  if (!supply) return car.motors.map(() => 0);
  const backVolts = car.motors.map((m) => m.torquePerAmp * speeds[m.axle] * car.ratio);
  // The controllers never let a motor charge the battery or brake the car: one turning too fast for
  // the voltage left is switched off, which may leave enough for no other to be.
  const on = car.motors.map((_, i) => !burnt[i]);
  for (;;) {
    let flow = supply.volts / supply.ohms;
    let ease = 1 / supply.ohms;
    car.motors.forEach((m, i) => {
      if (!on[i]) return;
      flow += backVolts[i]! / m.ohms;
      ease += 1 / m.ohms;
    });
    const volts = flow / ease;
    const over = car.motors.findIndex((_, i) => on[i] && backVolts[i]! > volts);
    if (over < 0) return car.motors.map((m, i) => (on[i] ? (volts - backVolts[i]!) / m.ohms : 0));
    on[over] = false;
  }
}

/** What `amps` through a motor puts on its axle. */
export const torqueOf = (car: Car, motor: FittedMotor, amps: number): number => amps * motor.torquePerAmp * car.ratio * GEAR_EFFICIENCY;

/** The winding's temperature after `dt` seconds at `amps`. */
export function heat(motor: FittedMotor, temp: number, amps: number, dt: number): number {
  const watts = amps ** 2 * motor.ohms - motor.coolingRate * (temp - AIR_TEMP);
  return temp + (watts / motor.heatCapacity) * dt;
}

export interface Forces {
  /** Holding the car still on the slope. */
  needed: number;
  /** The most the motors can push, from a standstill. */
  motor: number;
  /** The most the driven tyres can hold before they spin. */
  grip: number;
}

/** The three forces, in newtons, that decide whether a car can climb a steady slope. */
export function climbForces(car: Car, slope: number, burnt: boolean[] = []): Forces {
  const weight = car.totalMass * GRAVITY;
  const centreX = (car.bodyCentre.x * car.bodyMass) / car.totalMass;
  const centreY = (car.bodyCentre.y * car.bodyMass) / car.totalMass + car.wheelRadius;
  const pressed = weight * Math.cos(slope);
  const lean = (weight * (Math.cos(slope) * (car.wheelbase / 2 - centreX) + Math.sin(slope) * centreY)) / car.wheelbase;
  const rear = Math.min(pressed, Math.max(0, lean));
  const driven = (axle: Axle): boolean => car.motors.some((m, i) => m.axle === axle && !burnt[i]);
  const amps = drive(car, { rear: 0, front: 0 }, burnt);
  return {
    needed: weight * Math.sin(slope),
    motor: car.motors.reduce((sum, m, i) => sum + torqueOf(car, m, amps[i]!), 0) / car.wheelRadius,
    grip: car.grip * ((driven('rear') ? rear : 0) + (driven('front') ? pressed - rear : 0)),
  };
}
