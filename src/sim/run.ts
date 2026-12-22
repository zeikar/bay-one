import RAPIER from '@dimforge/rapier2d-deterministic-compat';
import type { Blueprint } from './blueprint';
import { AIR_TEMP, buildCar, climbForces, drive, GRAVITY, heat, torqueOf } from './car';
import type { Axle, Car, Forces } from './car';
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
/** With no motor or no battery, long enough to notice that the pedal does nothing. */
const DEAD_SECONDS = 0.8;
const FLIPPED_SECONDS = 1;
/** Keep watching this long after a part gives, so the player sees the car roll back. */
const AFTERMATH_SECONDS = 2.5;
const TRACE_SECONDS = 0.1;

export type Outcome = 'summit' | 'burnt' | 'flipped' | 'slipped' | 'stalled' | 'empty' | 'bridge' | 'dead';

export interface Sample {
  road: number;
  /** Of each motor. */
  temps: number[];
}

export interface Report {
  outcome: Outcome;
  /** Metres of road where it gave. */
  road: number;
  slope: number;
  seconds: number;
  /** Of the hottest motor. */
  peakTemp: number;
  /** How many motors burnt out, of how many, and which was the last. */
  burnt: number;
  motors: number;
  lastBurnt: number;
  missing: 'motor' | 'battery' | null;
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
  /** One per motor, in the order they are on the blueprint. */
  readonly temps: number[];
  readonly burnt: boolean[];
  /** 1 is full. */
  charge = 1;
  seconds = 0;
  best = 0;
  bridgeDown = false;
  /** How much faster the driven tyres turn than the ground passes, in m/s. */
  slip = 0;
  /** Which axle that is. */
  slipping: Axle = 'rear';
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
  private deadFor = 0;
  private lastBurnt = -1;
  private readonly missing: Report['missing'];
  private flippedFor = 0;
  private ending: { report: Report; in: number } | null = null;
  private readonly trace: Sample[] = [];

  constructor(blueprint: Blueprint) {
    const car = (this.car = buildCar(blueprint));
    this.temps = car.motors.map(() => AIR_TEMP);
    this.burnt = car.motors.map(() => false);
    this.missing = car.motors.length === 0 ? 'motor' : car.supply ? null : 'battery';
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
    for (const { x, y, w, h } of car.boxes) {
      world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2).setTranslation(x, y + h / 2).setDensity(0).setFriction(0.4), this.body);
    }
    this.rear = this.addAxle(-car.wheelbase / 2, axleY, car.rotorInertia.rear);
    this.front = this.addAxle(car.wheelbase / 2, axleY, car.rotorInertia.front);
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

    // Uphill is +x, so a wheel rolling uphill turns clockwise: negative. The motors sit in the car, so
    // what they feel is the wheel's spin relative to the body.
    const spin = this.body.angvel();
    const speeds = { rear: spin - this.rear.angvel(), front: spin - this.front.angvel() };
    // Once something has given, the run is over and the car only rolls.
    const powered = pedal && !this.ending;
    const amps = powered ? drive(car, speeds, this.burnt) : car.motors.map(() => 0);
    car.motors.forEach((motor, i) => {
      const push = torqueOf(car, motor, amps[i]!) * DT;
      // The motor pushes the body back as hard as it turns the wheel: this is what lifts the nose.
      this[motor.axle].applyTorqueImpulse(-push, true);
      this.body.applyTorqueImpulse(push, true);
      this.temps[i] = heat(motor, this.temps[i]!, amps[i]!, DT);
      this.peakTemp = Math.max(this.peakTemp, this.temps[i]!);
    });
    if (car.supply) {
      const total = amps.reduce((sum, a) => sum + a, 0);
      this.charge = Math.max(0, this.charge - (total * car.supply.volts * DT) / car.supply.joules);
    }

    this.world.step();
    this.seconds += DT;
    this.watch(pedal);
  }

  private watch(pedal: boolean): void {
    const { x } = this.body.translation();
    const here = hillAt(x);
    const v = this.body.linvel();
    this.speed = v.x * Math.cos(here.slope) + v.y * Math.sin(here.slope);
    this.slip = 0;
    for (const axle of this.drivenAxles()) {
      const slip = this.surfaceSpeed(axle) - this.speed;
      if (slip > this.slip) [this.slip, this.slipping] = [slip, axle];
    }

    if (this.trace.length <= this.seconds / TRACE_SECONDS) this.trace.push({ road: here.road, temps: [...this.temps] });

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
    this.deadFor = this.missing && pedal ? this.deadFor + DT : 0;
    this.flippedFor = Math.cos(this.body.rotation()) < 0.2 ? this.flippedFor + DT : 0;

    const tooHeavy = this.car.totalMass > bridge.maxMass && x > bridge.from + 0.5;
    // Even with its motor already burnt, rolling on.
    if (tooHeavy && !this.bridgeDown) this.breakBridge();
    if (this.ending) {
      this.ending.in -= DT;
      if (this.ending.in <= 0) this.report = this.ending.report;
      return;
    }

    if (tooHeavy) this.endSoon('bridge', here);
    else if (x >= SUMMIT_X) this.report = this.write('summit', here.road, here.slope);
    else if (this.burnOut()) {
      // Once the tyres have let go, the slope that beat them is the one at the furthest point.
      this.endSoon('burnt', { road: here.road, slope: this.lostGrip() ? this.bestSlope : here.slope });
    } else if (this.charge === 0) this.endSoon('empty', here);
    else if (this.deadFor > DEAD_SECONDS) this.report = this.write('dead', here.road, here.slope);
    else if (this.flippedFor > FLIPPED_SECONDS) this.report = this.write('flipped', here.road, here.slope);
    else if (this.stuckFor > STUCK_SECONDS) {
      // By now it may have slid back to where the hill is gentler: what beat it is the furthest point.
      const outcome = this.slippingFor > STUCK_SECONDS / 2 ? 'slipped' : 'stalled';
      this.report = this.write(outcome, this.best, this.bestSlope);
    }
  }

  private breakBridge(): void {
    this.world.removeCollider(this.planks, true);
    this.bridgeDown = true;
    // The planks catch the wheels, or a fast car would fly over the gap.
    for (const part of [this.body, this.rear, this.front]) {
      const { x, y } = part.linvel();
      part.setLinvel({ x: x * 0.1, y: Math.min(0, y) }, true);
      part.setAngvel(part.angvel() * 0.1, true);
    }
    // And whatever still bounces, the far bank stops: too heavy never gets across.
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 10).setTranslation(bridge.to + 0.1, 10 - bridge.depth).setFriction(0));
  }

  /** Burns out whatever has passed its limit. True when that leaves no motor running. */
  private burnOut(): boolean {
    this.car.motors.forEach((motor, i) => {
      if (this.burnt[i] || this.temps[i]! <= motor.maxTemp) return;
      this.burnt[i] = true;
      this.lastBurnt = i;
    });
    return this.allBurnt();
  }

  private allBurnt(): boolean {
    return this.burnt.length > 0 && this.burnt.every(Boolean);
  }

  /**
   * Motors that had already given out. When none is left the last one doesn't count as one of them, or
   * there would be nothing to say about what the car was doing when it gave.
   */
  private gone(): boolean[] {
    const all = this.allBurnt();
    return this.burnt.map((burnt, i) => burnt && !(all && i === this.lastBurnt));
  }

  private drivenAxles(): Axle[] {
    const gone = this.gone();
    return [...new Set(this.car.motors.filter((_, i) => !gone[i]).map((m) => m.axle))];
  }

  /** How fast an axle's tyres pass over the ground if they don't slip. */
  private surfaceSpeed(axle: Axle): number {
    return -this[axle].angvel() * this.car.wheelRadius;
  }

  private forces(slope: number): Forces {
    return climbForces(this.car, slope, this.gone());
  }

  /** Spinning alone isn't it: a strong car spins its wheels while it pulls away. */
  private lostGrip(): boolean {
    if (this.slip <= SPINNING || this.speed >= CRAWL) return false;
    const { grip, needed } = this.forces(this.bestSlope);
    return grip < needed;
  }

  private wheelState(): Report['wheels'] {
    if (this.lostGrip()) return 'spinning';
    return this.drivenAxles().every((axle) => Math.abs(this.surfaceSpeed(axle)) < CRAWL) ? 'stopped' : 'gripping';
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
      burnt: this.burnt.filter(Boolean).length,
      motors: this.burnt.length,
      lastBurnt: this.lastBurnt,
      missing: this.missing,
      wheels: this.wheelState(),
      forces: this.forces(slope),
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
