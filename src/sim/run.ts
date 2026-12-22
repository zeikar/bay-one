import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import type { Blueprint } from './blueprint';
import { AIR_TEMP, buildCar, climbForces, drive, GRAVITY, heat } from './car';
import type { Car, Forces } from './car';
import { BACK_X, bridge, hill, hillAt, SUMMIT_X } from './hill';

/** Loads the physics engine. Await once before the first Run. */
export const loadPhysics = (): Promise<void> => RAPIER.init();

export const DT = 1 / 240;
/** Where the car stands in the garage. */
export const START_X = -3;
/** With the pedal down and no new ground gained for this long, the car is not getting any further. */
const STUCK_SECONDS = 3;
/** Slower than this, in m/s, counts as not moving. */
const CRAWL = 0.7;
const SPINNING = 1;
const FLIPPED_SECONDS = 1;
/** Keep watching this long after a part gives, so the player sees the car roll back. */
const AFTERMATH_SECONDS = 2.5;
const TRACE_SECONDS = 0.1;

export type Outcome = 'summit' | 'burnt' | 'flipped' | 'slipped' | 'stalled' | 'empty' | 'bridge';

export interface Sample {
  road: number;
  temp: number;
}

export interface Report {
  outcome: Outcome;
  /** Metres of road where it gave. */
  road: number;
  slope: number;
  seconds: number;
  peakTemp: number;
  /** What the driven wheels were doing when it gave. Spinning means the tyres had lost the hill. */
  wheels: 'stopped' | 'spinning' | 'gripping';
  forces: Forces;
  /** The whole car, in kilograms. */
  mass: number;
  trace: Sample[];
}

export interface Pose {
  x: number;
  y: number;
  angle: number;
}

/** One drive up the hill. Same blueprint and same pedal, same result: no clock and no randomness in here. */
export class Run {
  readonly car: Car;
  temp = AIR_TEMP;
  /** 1 is full. */
  charge = 1;
  amps = 0;
  seconds = 0;
  best = 0;
  burnt = false;
  bridgeDown = false;
  /** How much faster the driven tyres turn than the ground passes, in m/s. */
  slip = 0;
  /** Metres per second along the road, uphill positive. */
  speed = 0;
  report: Report | null = null;

  private readonly world: RAPIER.World;
  private readonly body: RAPIER.RigidBody;
  private readonly planks: RAPIER.Collider;
  private readonly rear: RAPIER.RigidBody;
  private readonly front: RAPIER.RigidBody;
  private bestSlope = 0;
  private peakTemp = AIR_TEMP;
  private stuckFor = 0;
  private slippingFor = 0;
  private flippedFor = 0;
  private ending: { report: Report; in: number } | null = null;
  private readonly trace: Sample[] = [];

  constructor(blueprint: Blueprint) {
    const car = (this.car = buildCar(blueprint));
    const world = (this.world = new RAPIER.World({ x: 0, y: -GRAVITY }));
    world.timestep = DT;

    const ground = new Float32Array(hill.flatMap((p) => [p.x, p.ground]));
    world.createCollider(RAPIER.ColliderDesc.polyline(ground).setFriction(1).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 4).setTranslation(BACK_X - 0.5, 4).setFriction(0));

    const span = bridge.to - bridge.from + 0.2;
    this.planks = world.createCollider(
      RAPIER.ColliderDesc.cuboid(span / 2, 0.06)
        .setTranslation((bridge.from + bridge.to) / 2, -0.06)
        .setFriction(1)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply),
    );

    const axleY = car.wheelRadius + 0.01;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(START_X, axleY)
        .setCanSleep(false)
        .setAdditionalMassProperties(car.bodyMass, car.bodyCentre, car.bodyInertia),
    );
    // The frame and its roll cage. Weight comes from the parts, so the shape itself has none.
    const end = car.wheelbase / 2 + 0.1;
    const cage = RAPIER.ColliderDesc.convexHull(new Float32Array([-end, 0.02, end, 0.02, end, 0.3, 0.2, 0.95, -0.4, 0.95, -end, 0.45]));
    if (!cage) throw new Error('The roll cage has no volume');
    world.createCollider(cage.setDensity(0).setFriction(0.4), this.body);
    this.rear = this.addAxle(-car.wheelbase / 2, axleY, car.rotorInertiaAtWheel);
    this.front = this.addAxle(car.wheelbase / 2, axleY, 0);
  }

  /** Both wheels of an axle are one body: seen from the side they turn together. */
  private addAxle(offset: number, y: number, extraInertia: number): RAPIER.RigidBody {
    const { car, world } = this;
    const mass = car.wheelMass * 2;
    // Tyre and rim put most of the weight near the edge.
    const inertia = 0.75 * mass * car.wheelRadius ** 2 + extraInertia;
    const axle = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(START_X + offset, y)
        .setCanSleep(false)
        .setAngularDamping(0.05)
        .setAdditionalMassProperties(mass, { x: 0, y: 0 }, inertia),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(car.wheelRadius).setDensity(0).setFriction(car.grip).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply),
      axle,
    );
    const joint = world.createImpulseJoint(RAPIER.JointData.revolute({ x: offset, y: 0 }, { x: 0, y: 0 }), this.body, axle, true);
    joint.setContactsEnabled(false);
    return axle;
  }

  /** Advances one DT. Does nothing once there is a report. */
  step(pedal: boolean): void {
    if (this.report) return;
    const { car } = this;

    // Uphill is +x, so a wheel rolling uphill turns clockwise: negative. The motor sits in the car,
    // so what it feels is the wheel's spin relative to the body.
    const wheelSpeed = this.body.angvel() - this.rear.angvel();
    // Once something has given, the run is over and the car only rolls.
    const powered = pedal && !this.ending;
    const { amps, torque } = powered ? drive(car, wheelSpeed) : { amps: 0, torque: 0 };
    this.amps = amps;
    // The motor pushes the body back as hard as it turns the wheel: this is what lifts the nose.
    this.rear.applyTorqueImpulse(-torque * DT, true);
    this.body.applyTorqueImpulse(torque * DT, true);

    this.charge = Math.max(0, this.charge - (amps * car.battery.volts * DT) / car.battery.joules);
    this.temp = heat(car, this.temp, amps, DT);
    this.peakTemp = Math.max(this.peakTemp, this.temp);

    this.world.step();
    this.seconds += DT;
    this.watch(pedal);
  }

  private watch(pedal: boolean): void {
    const { x } = this.body.translation();
    const here = hillAt(x);
    const v = this.body.linvel();
    this.speed = v.x * Math.cos(here.slope) + v.y * Math.sin(here.slope);
    this.slip = -this.rear.angvel() * this.car.wheelRadius - this.speed;

    if (this.trace.length <= this.seconds / TRACE_SECONDS) this.trace.push({ road: here.road, temp: this.temp });

    // Whatever it still rolls after something gave doesn't count.
    const gained = !this.ending && here.road > this.best + 0.05;
    if (gained) {
      this.best = here.road;
      this.bestSlope = here.slope;
    }
    if (gained || !pedal) {
      this.stuckFor = 0;
      this.slippingFor = 0;
    } else if (this.speed < CRAWL) {
      // Not while it climbs: a second run-up covers old ground first.
      this.stuckFor += DT;
      if (this.slip > SPINNING) this.slippingFor += DT;
    }
    this.flippedFor = Math.cos(this.body.rotation()) < 0.2 ? this.flippedFor + DT : 0;

    if (this.ending) {
      this.ending.in -= DT;
      if (this.ending.in <= 0) this.report = this.ending.report;
      return;
    }

    if (this.car.totalMass > bridge.maxMass && x > bridge.from + 0.5) {
      this.world.removeCollider(this.planks, true);
      this.bridgeDown = true;
      // The planks catch the wheels, or a fast car would fly over the gap.
      for (const part of [this.body, this.rear, this.front]) {
        const { x: vx, y: vy } = part.linvel();
        part.setLinvel({ x: vx * 0.1, y: vy }, true);
      }
      this.endSoon('bridge', here);
    } else if (x >= SUMMIT_X) this.report = this.write('summit', here.road, here.slope);
    else if (this.temp > this.car.motor.maxTemp) {
      this.burnt = true;
      // Once the tyres have let go, the slope that beat them is the one at the furthest point.
      this.endSoon('burnt', { road: here.road, slope: this.lostGrip() ? this.bestSlope : here.slope });
    } else if (this.charge === 0) this.endSoon('empty', here);
    else if (this.flippedFor > FLIPPED_SECONDS) this.report = this.write('flipped', here.road, here.slope);
    else if (this.stuckFor > STUCK_SECONDS) {
      // By now it may have slid back to where the hill is gentler: what beat it is the furthest point.
      const outcome = this.slippingFor > STUCK_SECONDS / 2 ? 'slipped' : 'stalled';
      this.report = this.write(outcome, this.best, this.bestSlope);
    }
  }

  /** Spinning alone isn't it: a strong car spins its wheels while it pulls away. */
  private lostGrip(): boolean {
    if (this.slip <= SPINNING || this.speed >= CRAWL) return false;
    const { grip, needed } = climbForces(this.car, this.bestSlope);
    return grip < needed;
  }

  private wheelState(): Report['wheels'] {
    if (this.lostGrip()) return 'spinning';
    return Math.abs(this.slip + this.speed) < CRAWL ? 'stopped' : 'gripping';
  }

  private endSoon(outcome: Outcome, here: { road: number; slope: number }): void {
    this.ending = { report: this.write(outcome, here.road, here.slope), in: AFTERMATH_SECONDS };
  }

  private write(outcome: Outcome, road: number, slope: number): Report {
    return {
      outcome,
      road,
      slope,
      seconds: this.seconds,
      peakTemp: this.peakTemp,
      wheels: this.wheelState(),
      forces: climbForces(this.car, slope),
      mass: this.car.totalMass,
      trace: [...this.trace],
    };
  }

  get bodyPose(): Pose {
    return pose(this.body);
  }

  get rearPose(): Pose {
    return pose(this.rear);
  }

  get frontPose(): Pose {
    return pose(this.front);
  }

  /** Rapier's memory lives outside the garbage collector. */
  free(): void {
    this.world.free();
  }
}

function pose(body: RAPIER.RigidBody): Pose {
  const { x, y } = body.translation();
  return { x, y, angle: body.rotation() };
}
