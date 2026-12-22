import type { Blueprint } from './blueprint';
import { batteries, chassis, heatsinks, motors, mounts, wheels } from './parts';
import type { Battery, Motor } from './parts';

export const GRAVITY = 9.81;
export const AIR_TEMP = 25;
/** Share of the motor's torque that survives the gears. */
const GEAR_EFFICIENCY = 0.88;
const GEAR_MASS = 6;
/** Copper is about an eighth of a motor's weight and heats long before the casing does. */
const WINDING_HEAT_PER_KG = 385 / 8;
/** Cooling through the casing alone, in watts per degree per kg of motor. */
const CASING_COOLING = 0.35;
const ROTOR_INERTIA_PER_KG = 0.0004;

/** Everything the run needs to know about a built car. Positions are from the middle of the axle line. */
export interface Car {
  battery: Battery;
  motor: Motor;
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
  /** Joules to warm the winding by one degree. */
  heatCapacity: number;
  cooling: number;
  /** The rotor's own inertia as the wheels feel it through the gears. */
  rotorInertiaAtWheel: number;
}

export function buildCar(b: Blueprint): Car {
  const frame = chassis[b.chassis];
  const battery = batteries[b.battery];
  const motor = motors[b.motor];
  const wheel = wheels[b.wheels];
  const sink = heatsinks[b.heatsink];
  const half = frame.wheelbase / 2;

  const loads = [
    { mass: frame.mass, x: 0, y: frame.height },
    { mass: battery.mass, x: mounts[b.mount] * half, y: 0.16 },
    { mass: motor.mass + GEAR_MASS, x: -0.55 * half, y: 0.12 },
    { mass: sink.mass, x: -0.55 * half, y: 0.38 },
  ];
  const bodyMass = loads.reduce((sum, l) => sum + l.mass, 0);
  const centre = {
    x: loads.reduce((sum, l) => sum + l.mass * l.x, 0) / bodyMass,
    y: loads.reduce((sum, l) => sum + l.mass * l.y, 0) / bodyMass,
  };
  // The frame as a bar as long as the wheelbase, everything else as a point.
  const bodyInertia =
    (frame.mass * frame.wheelbase ** 2) / 12 +
    loads.reduce((sum, l) => sum + l.mass * ((l.x - centre.x) ** 2 + (l.y - centre.y) ** 2), 0);

  return {
    battery,
    motor,
    ratio: b.gear,
    wheelbase: frame.wheelbase,
    wheelRadius: wheel.radius,
    wheelMass: wheel.mass,
    grip: wheel.grip,
    bodyMass,
    bodyCentre: centre,
    bodyInertia,
    totalMass: bodyMass + wheel.mass * 4,
    heatCapacity: motor.mass * WINDING_HEAT_PER_KG,
    cooling: motor.mass * CASING_COOLING + sink.cooling,
    rotorInertiaAtWheel: motor.mass * ROTOR_INERTIA_PER_KG * b.gear ** 2,
  };
}

export interface Power {
  amps: number;
  /** Torque on the driven axle. */
  torque: number;
}

/** What the motor does with the pedal down and the axle turning at `wheelSpeed` rad/s. */
export function drive(car: Car, wheelSpeed: number): Power {
  const backVolts = car.motor.torquePerAmp * wheelSpeed * car.ratio;
  // The controller never lets the motor charge the battery or brake the car.
  const amps = Math.max(0, (car.battery.volts - backVolts) / (car.battery.ohms + car.motor.ohms));
  return { amps, torque: amps * car.motor.torquePerAmp * car.ratio * GEAR_EFFICIENCY };
}

/** The winding's temperature after `dt` seconds at `amps`. */
export function heat(car: Car, temp: number, amps: number, dt: number): number {
  const watts = amps ** 2 * car.motor.ohms - car.cooling * (temp - AIR_TEMP);
  return temp + (watts / car.heatCapacity) * dt;
}

export interface Forces {
  /** Holding the car still on the slope. */
  needed: number;
  /** The most the motor can push, from a standstill. */
  motor: number;
  /** The most the driven tyres can hold before they spin. */
  grip: number;
}

/** The three forces, in newtons, that decide whether a car can climb a steady slope. */
export function climbForces(car: Car, slope: number): Forces {
  const weight = car.totalMass * GRAVITY;
  const centreX = (car.bodyCentre.x * car.bodyMass) / car.totalMass;
  const centreY = (car.bodyCentre.y * car.bodyMass) / car.totalMass + car.wheelRadius;
  const toFrontAxle = car.wheelbase / 2 - centreX;
  const onRear = (weight * (Math.cos(slope) * toFrontAxle + Math.sin(slope) * centreY)) / car.wheelbase;
  return {
    needed: weight * Math.sin(slope),
    motor: drive(car, 0).torque / car.wheelRadius,
    grip: car.grip * Math.min(onRear, weight * Math.cos(slope)),
  };
}
