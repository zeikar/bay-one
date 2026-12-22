import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import type { Blueprint } from './blueprint';
import { cellsOf } from './blueprint';
import { contacts } from './build';
import type { Quat, Vec } from './grid';
import { add, dot, quaternionOf, rotate, scale, spin, sub } from './grid';
import type { Kind } from './parts';
import { AIR_TEMP, battery, CELL, gears, motor, parts, WHEEL_RADIUS } from './parts';
import type { Network, Position } from './power';
import { share, trace } from './power';
import { crate, crates, garage, HALF_WIDTH, profile, ramp } from './yard';

/** Loads the physics engine. Await once before the first World. */
export const loadPhysics = (): Promise<void> => RAPIER.init();

export const DT = 1 / 240;
export const GRAVITY = 9.81;
/** The middle of the floor of cell [0, 0, 0]. */
export const ORIGIN: Vec = [-3.4, 0, 0];
/** Neighbours that aren't joined need a little air between them, or they rub. */
const GAP = 0.05 * CELL;
const ROUND = 0.03 * CELL;
/** A cable gives this much more than the distance it was fitted over, in metres. */
const SLACK = 0.5;
/** Anything this far down fell off the edge. */
const LOST = -25;

export const cellMiddle = (c: Vec): Vec => [ORIGIN[0] + c[0] * CELL, ORIGIN[1] + (c[1] + 0.5) * CELL, ORIGIN[2] + c[2] * CELL];

export interface Pose {
  at: Vec;
  turn: Quat;
}

interface Shaft {
  part: number;
  from: RAPIER.RigidBody;
  to: RAPIER.RigidBody;
  /** As seen by `from`. */
  axis: Vec;
}

const vec = (v: Vec): { x: number; y: number; z: number } => ({ x: v[0], y: v[1], z: v[2] });
const tuple = (v: { x: number; y: number; z: number }): Vec => [v.x, v.y, v.z];

function shapeFor(kind: Kind): RAPIER.ColliderDesc {
  if (kind === 'wheel') {
    // Its rim must not touch the block beside it, nor its face the block behind it.
    return RAPIER.ColliderDesc.roundCylinder(CELL / 2 - GAP - 0.03, WHEEL_RADIUS - GAP - 0.03, 0.03);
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
  /** Motors whose shaft and casing are held together some other way round, so they can't turn. */
  readonly locked = new Set<number>();
  /** Motors with nothing on their shaft. They spin freely and draw next to nothing. */
  readonly idle = new Set<number>();
  /** Places in the blueprint's list of cables. */
  readonly unplugged = new Set<number>();
  shorted = false;
  /** How far the whole build was lowered to stand on the floor, in metres. */
  readonly lowered: number;

  private readonly world: RAPIER.World;
  private readonly bodyOf: RAPIER.RigidBody[];
  private readonly startOf: Pose[];
  private readonly shafts: Shaft[] = [];
  private readonly bodies: RAPIER.RigidBody[];
  private readonly crates: RAPIER.RigidBody[];
  private readonly cableLength: number[];
  private network: Network = { feeds: [], braked: new Set() };
  private traced = '';

  constructor(private readonly blueprint: Blueprint) {
    const all = blueprint.parts;
    this.temps = all.map(() => AIR_TEMP);
    this.charge = all.map(() => 1);
    this.amps = all.map(() => 0);
    this.speeds = all.map(() => 0);
    const world = (this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }));
    world.timestep = DT;
    world.numSolverIterations = 8;
    this.addGround();

    const lowest = Math.min(...all.flatMap((p) => cellsOf(p).map((c) => c[1])));
    this.lowered = all.length > 0 ? lowest * CELL : 0;

    // Whatever is held fast is one body, however many parts it has.
    const joined = contacts(all);
    const group = all.map((_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
    for (const c of joined) if (!c.turner) group[root(c.b)] = root(c.a);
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
      world.createCollider(
        shapeFor(p.kind)
          .setTranslation(...middle)
          .setRotation(turn)
          .setMass(parts[p.kind].mass)
          .setFriction(p.kind === 'wheel' ? 1 : 0.5)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply),
        body,
      );
      return body;
    });
    this.bodies = [...bodies.values()];

    for (const { a, b, cell, out, turner } of joined) {
      if (!turner) continue;
      const [part, other, axis, from] = turner === 'a' ? ([a, b, out, cell] as const) : ([b, a, scale(out, -1), add(cell, out)] as const);
      if (root(part) === root(other)) {
        this.locked.add(part);
        continue;
      }
      const anchor = vec(add(sub(cellMiddle(from), [0, this.lowered, 0]), scale(axis, CELL / 2)));
      world.createImpulseJoint(RAPIER.JointData.revolute(anchor, anchor, vec(axis)), this.bodyOf[part]!, this.bodyOf[other]!, true);
      this.shafts.push({ part, from: this.bodyOf[part]!, to: this.bodyOf[other]!, axis });
    }

    const busy = new Set(this.shafts.map((s) => s.part));
    all.forEach((p, i) => p.kind === 'motor' && !busy.has(i) && !this.locked.has(i) && this.idle.add(i));

    this.crates = crates.map((at) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...at));
      const half = crate.size / 2 - 0.01;
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(half, half, half, 0.01).setMass(crate.mass).setFriction(0.6), body);
      return body;
    });
    this.cableLength = blueprint.cables.map((_, i) => this.cableSpan(i) + SLACK);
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
    const { x, z, length, height, width } = ramp;
    const wedge = [-width / 2, width / 2].flatMap((w) => [x, 0, z + w, x + length, 0, z + w, x + length, height, z + w]);
    const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(wedge));
    if (!hull) throw new Error('The ramp has no volume');
    world.createCollider(grip(hull));
  }

  /** Advances one DT with the levers as `position` has them, by place in the list of parts. */
  step(position: (part: number) => Position): void {
    this.power(position);
    this.world.step();
    this.seconds += DT;
    this.blueprint.cables.forEach((_, i) => {
      if (!this.unplugged.has(i) && this.cableSpan(i) > this.cableLength[i]!) this.unplugged.add(i);
    });
    for (const body of [...this.bodies, ...this.crates]) if (body.translation().y < LOST && body.isEnabled()) body.setEnabled(false);
  }

  private power(position: (part: number) => Position): void {
    const all = this.blueprint.parts;
    const now = all.map((p, i) => (p.kind === 'lever' ? position(i) : '')).join() + [...this.unplugged].join();
    if (now !== this.traced) {
      this.traced = now;
      this.network = trace(this.blueprint, this.blueprint.cables.filter((_, i) => !this.unplugged.has(i)), position);
    }
    this.measure();
    this.amps.fill(0);
    this.shorted = false;
    const volts = (i: number): number => this.speeds[i]! * motor.strength * gears[all[i]!.gear ?? 'middle'];
    for (const feed of this.network.feeds) {
      const full = feed.batteries.filter((i) => this.charge[i]! > 0);
      const running = feed.motors.filter((m) => !this.burnt.has(m.part) && !this.idle.has(m.part));
      const signs = running.map((m) => (all[m.part]!.reversed ? -m.sign : m.sign) as 1 | -1);
      const shorted = feed.shorted && full.length > 0;
      this.shorted ||= shorted;
      const { amps, total } = shorted
        ? { amps: running.map(() => 0), total: (battery.volts / battery.ohms) * full.length }
        : share(full.length, running.map((m, i) => ({ sign: signs[i]!, backVolts: volts(m.part) })));
      running.forEach((m, i) => (this.amps[m.part] = amps[i]!));
      for (const i of full) {
        this.amps[i] = total / full.length;
        this.charge[i] = Math.min(1, Math.max(0, this.charge[i]! - (this.amps[i]! * battery.volts * DT) / battery.joules));
      }
    }
    for (const i of this.network.braked) if (!this.burnt.has(i)) this.amps[i] = -volts(i) / motor.ohms;

    all.forEach((p, i) => {
      if (p.kind !== 'motor') return;
      const amps = this.amps[i]!;
      const watts = amps ** 2 * motor.ohms - motor.cooling * (this.temps[i]! - AIR_TEMP);
      this.temps[i] = this.temps[i]! + (watts / motor.heatCapacity) * DT;
      if (this.temps[i]! > motor.maxTemp) this.burnt.add(i);
    });
    for (const { part, from, to, axis } of this.shafts) {
      if (all[part]!.kind !== 'motor') continue;
      const gear = gears[all[part]!.gear ?? 'middle'];
      const pull = motor.strength * gear;
      const along = spin(from.rotation(), axis);
      // A light wheel would reach full speed within one step and overshoot, so the push is eased by
      // how much it would change the speed that made it.
      const give = lightness(from, along) + lightness(to, along);
      let push = (pull * this.amps[part]! * DT) / (1 + (DT * pull ** 2 * give) / motor.ohms);
      // Rubbing works against whatever turning is left, and never past a standstill.
      const left = this.speeds[part]! + push * give;
      const rub = motor.drag * gear * DT;
      push -= Math.min(rub, Math.max(-rub, left / give));
      to.applyTorqueImpulse(vec(scale(along, push)), true);
      from.applyTorqueImpulse(vec(scale(along, -push)), true);
    }
  }

  private measure(): void {
    for (const { part, from, to, axis } of this.shafts) {
      this.speeds[part] = dot(sub(tuple(to.angvel()), tuple(from.angvel())), spin(from.rotation(), axis));
    }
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

/** How readily a body starts to spin about an axis. */
function lightness(body: RAPIER.RigidBody, axis: Vec): number {
  const m = body.effectiveWorldInvInertia();
  const [x, y, z] = axis;
  return m.m11 * x * x + m.m22 * y * y + m.m33 * z * z + 2 * (m.m12 * x * y + m.m13 * x * z + m.m23 * y * z);
}

function times(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
