import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import type { Blueprint } from './blueprint';
import { cellsOf, weightOf } from './blueprint';
import { contacts } from './build';
import type { Quat, Vec } from './grid';
import { add, dot, quaternionOf, rotate, scale, spin, sub } from './grid';
import type { Kind } from './parts';
import { AIR_TEMP, battery, CELL, gears, HOLDING, motor, parts, WHEEL_RADIUS } from './parts';
import type { Feed, Network, Position } from './power';
import { supply, trace } from './power';
import { bell, bench, crate, crates, farEdge, farSide, gallows, gaps, garage, groundAt, HALF_WIDTH, post, profile, ramp, shelf, trees, trunk } from './yard';

/** Loads the physics engine. Await once before the first World. */
export const loadPhysics = (): Promise<void> => RAPIER.init();

export const DT = 1 / 240;
/** How many steps apart the parts are looked at for having crossed the gap. */
const LOOK = 8;
export const GRAVITY = 9.81;
/** The middle of the floor of cell [0, 0, 0]. */
export const ORIGIN: Vec = [-3.4, 0, 0];
/** Neighbours that aren't joined need a little air between them, or they rub. */
const GAP = 0.05 * CELL;
const ROUND = 0.03 * CELL;
/** A cable gives this much more than the distance it was fitted over, in metres. */
const SLACK = 0.5;
/** Metres a second that count as a blow to the bell. Untouched it hangs perfectly still. */
const STRUCK = 0.05;
/** Anything this far down fell off the edge. */
const LOST = -25;
/** Newton metres for each radian a second: enough to stop anything that a limited force can stop. */
const FIRM = 1e5;
const UNLIMITED = 1e9;
/** Newton metres that rubbing takes on a shaft no motor turns: at least this, and more for each kilogram of the machine. */
const BEARING = 0.5;
const BEARING_PER_KG = 0.002;
/** And how much rolling slows a wheel, and what is fixed to it, in radians a second, each second. */
const ROLLING = 0.5;
/** Half a wheel's width, but for its rounded edge. */
const WHEEL_HALF = CELL / 2 - GAP - 0.03;
/** Seconds a motor with nothing on its shaft takes to get to speed. */
const SPIN_UP = 0.1;

export const cellMiddle = (c: Vec): Vec => [ORIGIN[0] + c[0] * CELL, ORIGIN[1] + (c[1] + 0.5) * CELL, ORIGIN[2] + c[2] * CELL];

export interface Pose {
  at: Vec;
  turn: Quat;
}

interface Shaft {
  /** The motors that turn it. Two motors can meet end to end. */
  motors: number[];
  joint: RAPIER.RevoluteImpulseJoint;
  from: RAPIER.RigidBody;
  to: RAPIER.RigidBody;
  /** As seen by `from`. */
  axis: Vec;
  /** Where it was built, which both bodies see alike. */
  at: Vec;
  /** Keeps it as it is while a motor in the holding gear gets no power. */
  lock: RAPIER.ImpulseJoint | null;
}

const vec = (v: Vec): { x: number; y: number; z: number } => ({ x: v[0], y: v[1], z: v[2] });
const tuple = (v: { x: number; y: number; z: number }): Vec => [v.x, v.y, v.z];

/** Whether two shafts, each through a cell and along one axis of the grid, lie on one line. */
function inLine(p: { at: Vec; out: Vec }, q: { at: Vec; out: Vec }): boolean {
  const apart = sub(q.at, p.at);
  return p.out.every((n, i) => n !== 0 ? q.out[i] !== 0 : apart[i] === 0);
}

function shapeFor(kind: Kind): RAPIER.ColliderDesc {
  if (kind === 'wheel') {
    // Its rim must not touch the block beside it, nor its face the block behind it.
    return RAPIER.ColliderDesc.roundCylinder(WHEEL_HALF, WHEEL_RADIUS - GAP - 0.03, 0.03);
  }
  const { cells } = parts[kind];
  const half = [0, 1, 2].map((i) => {
    const along = cells.map((c) => c[i]!);
    return ((Math.max(...along) - Math.min(...along) + 1) * CELL) / 2 - GAP - ROUND;
  }) as [number, number, number];
  return RAPIER.ColliderDesc.roundCuboid(...half, ROUND);
}

/** The middle of a part, measured from its own [0, 0, 0], in cells. */
export function middleOf(kind: Kind): Vec {
  const { cells } = parts[kind];
  return scale(cells.reduce(add, [0, 0, 0]), 1 / cells.length);
}

/** A machine let go in the yard. Same blueprint and same levers, same result: no clock and no randomness in here. */
export class World {
  seconds = 0;
  /** By place in the blueprint's list of parts. Only motors warm up, only batteries run down. */
  readonly temps: number[];
  readonly charge: number[];
  readonly amps: number[];
  readonly burnt = new Set<number>();
  /** Turns of a motor's shaft, in radians a second. */
  readonly speeds: number[];
  /** Motors whose shaft and casing are held together somewhere else too, so they can't turn. */
  readonly locked = new Set<number>();
  /** Motors with nothing on their shaft. */
  readonly idle = new Set<number>();
  /** Places in the blueprint's list of cables. */
  readonly unplugged = new Set<number>();
  shorted = false;
  /** The whole machine got over the gap in the road, and stayed there for a second. */
  crossed = false;
  /** It was over the gap whole, but not for long enough. */
  slipped = false;
  /** The bell moved. Nothing in the yard moves by itself, so the machine struck it, or something the machine threw. */
  rung = false;
  /** How much the last step changed the bell's speed, in metres a second. A blow does that at once, its own swing hardly. */
  blow = 0;
  /** Something fell off the edge of the yard. */
  lost = false;
  /** How far the whole build was lowered to stand on the floor, in metres. */
  readonly lowered: number;

  private readonly world: RAPIER.World;
  private readonly bodyOf: RAPIER.RigidBody[];
  private readonly startOf: Pose[];
  private readonly shafts: Shaft[] = [];
  private readonly bodies: RAPIER.RigidBody[];
  /** Bodies joined by shafts, however many are in between. */
  private readonly wholes: RAPIER.RigidBody[][];
  private readonly tyres: RAPIER.Collider[] = [];
  /** Every body with a wheel in it. */
  private readonly rolling: RAPIER.RigidBody[];
  private readonly crates: RAPIER.RigidBody[];
  private readonly bell: RAPIER.RigidBody | null;
  private swing = 0;
  private readonly cableLength: number[];
  private network: Network = { feeds: [], braked: new Set() };
  /** Volts across each motor, or null while nothing is joined to it. */
  private readonly volts: (number | null)[];
  private traced = '';
  /** Where each part was along the road, which came over the gap, and for how long all have been across. */
  private readonly along: number[];
  private readonly passed = new Set<number>();
  private across = 0;
  private steps = 0;

  /** `rim` is how high the bell hangs, or null for a yard without one. */
  constructor(private readonly blueprint: Blueprint, private readonly gap = gaps[0]!, readonly rim: number | null = null) {
    const all = blueprint.parts;
    this.temps = all.map(() => AIR_TEMP);
    this.charge = all.map(() => 1);
    this.amps = all.map(() => 0);
    this.speeds = all.map(() => 0);
    this.volts = all.map(() => null);
    const world = (this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }));
    world.timestep = DT;
    world.numSolverIterations = 8;
    this.addGround();

    const lowest = Math.min(...all.flatMap((p) => cellsOf(p).map((c) => c[1])));
    // Shapes are a little smaller than their cells, and a heavy machine dropped even that far may hop.
    this.lowered = all.length > 0 ? lowest * CELL + GAP : 0;

    // Whatever is held fast is one body, however many parts it has.
    const joined = contacts(all);
    const group = all.map((_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
    for (const c of joined) if (c.turners.length === 0) group[root(c.b)] = root(c.a);
    const bodies = new Map<number, RAPIER.RigidBody>();
    this.startOf = all.map((p) => {
      const at = sub(cellMiddle(p.at), [0, this.lowered, 0]);
      return { at, turn: quaternionOf(p.turn) };
    });
    this.bodyOf = all.map((p, i) => {
      let body = bodies.get(root(i));
      if (!body) {
        // Its own frame is the yard's, so a part's place in it is where it started.
        body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setAngularDamping(0.05));
        bodies.set(root(i), body);
      }
      const { at, turn } = this.startOf[i]!;
      const middle = add(at, scale(rotate(p.turn, middleOf(p.kind)), CELL));
      const collider = world.createCollider(
        shapeFor(p.kind)
          .setTranslation(...middle)
          .setRotation(turn)
          .setMass(parts[p.kind].mass)
          .setFriction(p.kind === 'wheel' ? 1 : 0.5)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply),
        body,
      );
      if (p.kind === 'wheel') this.tyres.push(collider);
      return body;
    });
    this.bodies = [...bodies.values()];

    const hinges: { a: number; b: number; at: Vec; out: Vec; motors: number[] }[] = [];
    const weight = weightOf(blueprint);
    for (const { a, b, cell, out, turners } of joined) {
      if (turners.length === 0) continue;
      const motors = turners.filter((i) => all[i]!.kind === 'motor');
      if (root(a) === root(b)) {
        for (const i of motors) this.locked.add(i);
        continue;
      }
      // Two shafts between the same two bodies only turn when they are in line.
      const hinge = { a: root(a), b: root(b), at: cell, out, motors };
      for (const other of hinges) {
        const samePair = (other.a === hinge.a && other.b === hinge.b) || (other.a === hinge.b && other.b === hinge.a);
        if (samePair && !inLine(hinge, other)) for (const i of [...motors, ...other.motors]) this.locked.add(i);
      }
      hinges.push(hinge);
      const middle = add(sub(cellMiddle(cell), [0, this.lowered, 0]), scale(out, CELL / 2));
      const anchor = vec(middle);
      const [from, to] = [this.bodyOf[a]!, this.bodyOf[b]!];
      const joint = world.createImpulseJoint(RAPIER.JointData.revolute(anchor, anchor, vec(out)), from, to, true) as RAPIER.RevoluteImpulseJoint;
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      // Bearings rub a little. Without that, a heavy cart creeps off by itself on level ground.
      joint.setMotorMaxForce(Math.max(BEARING, BEARING_PER_KG * weight));
      joint.configureMotorVelocity(0, FIRM);
      this.shafts.push({ motors, joint, from, to, axis: out, at: middle, lock: null });
      // Locked while it strains against something, it needs more rounds to settle, or it pushes the machine along.
      if (motors.some((i) => all[i]!.gear === HOLDING)) for (const body of [from, to]) body.setAdditionalSolverIterations(16);
    }
    this.rolling = this.bodies.filter((o) => all.some((p, i) => p.kind === 'wheel' && this.bodyOf[i] === o));
    this.wholes = this.bodies.map((o) => [o]);
    for (const { from, to } of this.shafts) {
      const [one, other] = [from, to].map((o) => this.wholes.find((w) => w.includes(o))!) as [RAPIER.RigidBody[], RAPIER.RigidBody[]];
      if (one === other) continue;
      one.push(...other);
      this.wholes.splice(this.wholes.indexOf(other), 1);
    }
    const busy = new Set(this.shafts.flatMap((s) => s.motors));
    all.forEach((p, i) => p.kind === 'motor' && !busy.has(i) && !this.locked.has(i) && this.idle.add(i));

    this.crates = crates.map((at) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...at));
      const half = crate.size / 2 - 0.01;
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(half, half, half, 0.01).setMass(crate.mass).setFriction(0.6), body);
      return body;
    });
    this.bell = rim === null ? null : this.hangBell(rim);
    this.cableLength = blueprint.cables.map((_, i) => this.cableSpan(i) + SLACK);
    this.along = all.map((_, i) => this.middle(i)[0]);
  }

  private addGround(): void {
    const { world } = this;
    const grip = (d: RAPIER.ColliderDesc): RAPIER.ColliderDesc => d.setFriction(1).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply);
    const corners = profile.flatMap(({ x, y }) => [x, y, -HALF_WIDTH, x, y, HALF_WIDTH]);
    const faces = profile.slice(1).flatMap((_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]);
    world.createCollider(grip(RAPIER.ColliderDesc.trimesh(new Float32Array(corners), new Uint32Array(faces), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)));
    const { back, left, right } = garage;
    const wall = (hx: number, hz: number, x: number, z: number): void => void world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 2.3, hz).setTranslation(x, 2.3, z).setFriction(0.3));
    wall(-back / 2, 0.1, back / 2, left);
    wall(0.1, (right - left) / 2, back - 0.1, (right + left) / 2);
    // The post beside the door.
    wall(0.13, 0.55, 0, left + 0.55);
    for (const { size: [w, h, d], at } of [...Object.values(bench), ...shelf, post]) world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(...at).setFriction(0.5));
    for (const tree of trees) {
      const [top, bottom] = [trunk.height * tree.size, -trunk.depth];
      world.createCollider(RAPIER.ColliderDesc.cylinder((top - bottom) / 2, trunk.radius * tree.size).setTranslation(tree.x, groundAt(tree.x) + (top + bottom) / 2, tree.z).setFriction(0.5));
    }
    const { x, z, length, height, width } = ramp;
    const wedge = [-width / 2, width / 2].flatMap((w) => [x, 0, z + w, x + length, 0, z + w, x + length, height, z + w]);
    const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(wedge));
    if (!hull) throw new Error('The ramp has no volume');
    world.createCollider(grip(hull));
    const { size: [w, h, d], at } = farSide(this.gap);
    world.createCollider(grip(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(...at)));
  }

  /** From a post and a boom that nothing moves, free to swing every way. */
  private hangBell(rim: number): RAPIER.RigidBody {
    const { world } = this;
    const { x, z, radius, crown, height, link, mass } = bell;
    for (const { size: [w, h, d], at } of gallows(rim)) world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(...at).setFriction(0.5));
    // Its own frame starts where it hangs from.
    const hook = { x, y: rim + height + link, z };
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, hook.y, z).setLinearDamping(0.6).setAngularDamping(0.6));
    const round = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
    const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(round.flatMap((a) => [[radius, height], [crown, 0]].flatMap(([r, down]) => [Math.cos(a) * r!, -link - down!, Math.sin(a) * r!]))));
    if (!hull) throw new Error('The bell has no volume');
    world.createCollider(hull.setMass(mass).setFriction(0.3), body);
    const beam = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createImpulseJoint(RAPIER.JointData.spherical(hook, { x: 0, y: 0, z: 0 }), beam, body, true);
    return body;
  }

  /** Where the bell is hung from, and how it swings there. */
  bellAt(): Pose | null {
    return this.bell && { at: tuple(this.bell.translation()), turn: this.bell.rotation() };
  }

  /** Advances one DT with the levers as `position` has them, by place in the list of parts. */
  step(position: (part: number) => Position): void {
    this.wire(position);
    this.push();
    // Rapier keeps where a wheel touched while it rolls on by a degree or so, which leaves the ground holding it
    // up from behind and pushing it along. Setting its shape, though to the same, makes it look again.
    for (const tyre of this.tyres) tyre.setHalfHeight(WHEEL_HALF);
    this.world.step();
    for (const body of this.rolling) {
      const turning = tuple(body.angvel());
      body.setAngvel(vec(scale(turning, Math.max(0, 1 - (ROLLING * DT) / (Math.hypot(...turning) || 1)))), true);
    }
    this.seconds += DT;
    this.meter();
    this.blueprint.cables.forEach((_, i) => {
      if (!this.unplugged.has(i) && this.cableSpan(i) > this.cableLength[i]!) this.unplugged.add(i);
    });
    if (this.bell) {
      const speed = Math.hypot(...tuple(this.bell.linvel()));
      this.blow = Math.abs(speed - this.swing);
      this.swing = speed;
      this.rung ||= speed > STRUCK;
    }
    // Asking after every part is slow, and none gets far in so few steps.
    if (this.steps++ % LOOK === 0) this.lookAcross();
    // A machine stops falling all at once, or it would end up in pieces.
    for (const whole of [...this.wholes, ...this.crates.map((o) => [o])]) {
      if (!whole[0]!.isEnabled() || whole.some((o) => o.worldCom().y >= LOST)) continue;
      for (const body of whole) body.setEnabled(false);
      this.lost ||= this.bodies.includes(whole[0]!);
    }
  }

  /** Whoever goes round on the ground gets to the far side too, so every part has to pass its edge above the road. */
  private lookAcross(): void {
    if (this.crossed) return;
    const edge = farEdge(this.gap);
    let all = this.blueprint.parts.some((p) => p.kind === 'battery');
    this.blueprint.parts.forEach((_, i) => {
      const [x, y] = this.middle(i);
      if (x < edge) this.passed.delete(i);
      else if (this.along[i]! < edge && y > ramp.height) this.passed.add(i);
      this.along[i] = x;
      all &&= this.passed.has(i) && y > ramp.height;
    });
    this.slipped ||= !all && this.across > 0;
    this.across = all ? this.across + LOOK * DT : 0;
    this.crossed = this.across >= 1;
  }

  /** What a motor's shaft gets for each amp, and gives back in volts for each radian a second. */
  private pull(i: number): number {
    return motor.strength * gears[this.blueprint.parts[i]!.gear ?? 'middle'];
  }

  /** Rubbing in the gears, seen from the shaft. */
  private rub(i: number): number {
    return motor.drag * gears[this.blueprint.parts[i]!.gear ?? 'middle'];
  }

  private runningOn(feed: Feed): Feed['motors'] {
    return feed.motors.filter((m) => !this.burnt.has(m.part));
  }

  private chargedIn(feed: Feed): number[] {
    return feed.batteries.filter((i) => this.charge[i]! > 0);
  }

  /** Works out the volts across every motor. */
  private wire(position: (part: number) => Position): void {
    const all = this.blueprint.parts;
    const now = all.map((p, i) => (p.kind === 'lever' ? position(i) : '')).join() + [...this.unplugged].join();
    if (now !== this.traced) {
      this.traced = now;
      this.network = trace(this.blueprint, this.blueprint.cables.filter((_, i) => !this.unplugged.has(i)), position);
    }
    this.volts.fill(null);
    this.shorted = false;
    const facing = (i: number): 1 | -1 => (all[i]!.reversed ? -1 : 1);
    for (const feed of this.network.feeds) {
      const charged = this.chargedIn(feed).length;
      if (charged === 0) continue;
      this.shorted ||= feed.shorted;
      const running = this.runningOn(feed).map(({ part, sign }) => ({ part, sign: (sign * facing(part)) as 1 | -1, backVolts: this.speeds[part]! * this.pull(part) }));
      const volts = feed.shorted ? 0 : supply(charged, running);
      for (const { part, sign } of running) this.volts[part] = sign * volts;
    }
    for (const i of this.network.braked) if (!this.burnt.has(i)) this.volts[i] = 0;
  }

  /** Hands each shaft to the physics engine, which finds the speed that the motor and its load agree on. */
  private push(): void {
    for (const shaft of this.shafts) {
      const { motors, joint } = shaft;
      if (motors.length === 0) continue;
      // A motor's push falls evenly from its most at a standstill to none at full speed.
      let [stalled, slope, rub, speed] = [0, 0, 0, 0];
      let holds = false;
      for (const i of motors) {
        const volts = this.volts[i];
        holds ||= !volts && this.blueprint.parts[i]!.gear === HOLDING;
        rub += this.rub(i);
        speed = this.speeds[i]!;
        if (volts == null) continue;
        stalled += (volts * this.pull(i)) / motor.ohms;
        slope += this.pull(i) ** 2 / motor.ohms;
      }
      this.hold(shaft, holds);
      if (Math.abs(stalled) > rub) {
        joint.setMotorMaxForce(UNLIMITED);
        joint.configureMotorVelocity((stalled - Math.sign(stalled) * rub) / slope, slope);
      } else {
        // Too weak to turn itself, so it only holds back whatever turns it.
        joint.setMotorMaxForce(rub + slope * Math.abs(speed));
        joint.configureMotorVelocity(0, FIRM);
      }
    }
    for (const i of this.idle) {
      const volts = this.volts[i] ?? 0;
      const free = (Math.sign(volts) * Math.max(0, Math.abs(volts) - (this.rub(i) * motor.ohms) / this.pull(i))) / this.pull(i);
      this.speeds[i] = this.speeds[i]! + ((free - this.speeds[i]!) * DT) / SPIN_UP;
    }
  }

  /** Fixes the two sides of a shaft to each other the way they are now, or lets them go. */
  private hold(shaft: Shaft, holds: boolean): void {
    if (holds === (shaft.lock !== null)) return;
    if (shaft.lock) {
      this.world.removeImpulseJoint(shaft.lock, true);
      shaft.lock = null;
      return;
    }
    const [from, to] = [shaft.from.rotation(), shaft.to.rotation()];
    const back = { w: to.w, x: -to.x, y: -to.y, z: -to.z };
    const asBuilt = RAPIER.JointData.fixed(vec(shaft.at), { w: 1, x: 0, y: 0, z: 0 }, vec(shaft.at), times(back, from));
    shaft.lock = this.world.createImpulseJoint(asBuilt, shaft.from, shaft.to, true);
  }

  /** Reads how fast everything turns now, and the current, charge and heat that go with it. */
  private meter(): void {
    const all = this.blueprint.parts;
    for (const { motors, from, to, axis, lock } of this.shafts) {
      if (motors.length === 0) continue;
      const speed = lock ? 0 : dot(sub(tuple(to.angvel()), tuple(from.angvel())), spin(from.rotation(), axis));
      for (const i of motors) this.speeds[i] = speed;
    }
    all.forEach((p, i) => {
      if (p.kind !== 'motor') return;
      const volts = this.volts[i];
      const amps = volts == null ? 0 : (volts - this.speeds[i]! * this.pull(i)) / motor.ohms;
      this.amps[i] = amps;
      const watts = amps ** 2 * motor.ohms - motor.cooling * (this.temps[i]! - AIR_TEMP);
      this.temps[i] = this.temps[i]! + (watts / motor.heatCapacity) * DT;
    });
    for (const feed of this.network.feeds) {
      const charged = this.chargedIn(feed);
      const drawn = feed.shorted
        ? (battery.volts / battery.ohms) * charged.length
        : this.runningOn(feed).reduce((sum, { part, sign }) => sum + (all[part]!.reversed ? -sign : sign) * this.amps[part]!, 0);
      for (const i of feed.batteries) this.amps[i] = 0;
      for (const i of charged) {
        this.amps[i] = drawn / charged.length;
        this.charge[i] = Math.min(1, Math.max(0, this.charge[i]! - (this.amps[i]! * battery.volts * DT) / battery.joules));
      }
    }
    all.forEach((p, i) => p.kind === 'motor' && this.temps[i]! > motor.maxTemp && this.burnt.add(i));
  }

  private cableSpan(i: number): number {
    const [a, b] = this.blueprint.cables[i]!;
    return Math.hypot(...sub(this.middle(a), this.middle(b)));
  }

  /** Where the middle of a part is now. */
  middle(i: number): Vec {
    const { at, turn } = this.poseOf(i);
    return add(at, spin(turn, scale(middleOf(this.blueprint.parts[i]!.kind), CELL)));
  }

  /** Where a part's own [0, 0, 0] is now. */
  poseOf(i: number): Pose {
    const body = this.bodyOf[i]!;
    const start = this.startOf[i]!;
    const turn = body.rotation();
    return { at: add(tuple(body.translation()), spin(turn, start.at)), turn: times(turn, start.turn) };
  }

  crateAt(i: number): Pose {
    const body = this.crates[i]!;
    return { at: tuple(body.translation()), turn: body.rotation() };
  }

  /** Rapier's memory lives outside the garbage collector. */
  free(): void {
    this.world.free();
  }
}

function times(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
