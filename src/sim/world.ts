import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import type { Blueprint } from './blueprint';
import { cellsOf, weightOf } from './blueprint';
import type { Contact } from './build';
import { contacts } from './build';
import type { Quat, Vec } from './grid';
import { add, dot, quaternionOf, rotate, scale, spin, sub, turns } from './grid';
import type { Kind } from './parts';
import { AIR_TEMP, battery, CELL, driven, eye, keepsStill, motor, ohmsOf, parts, piston, pullOf, rubOf, switches, WHEEL_RADIUS } from './parts';
import type { Feed, Network, Position } from './power';
import { supply, trace } from './power';
import { ball, bell, bench, crate, crates, farEdge, farSide, gallows, gaps, garage, groundAt, HALF_WIDTH, post, profile, ramp, shelf, tee, trees, trunk } from './yard';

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
/** A piston's rod goes in and out of any casing. */
const ROD = { itself: 2, casing: 4, radius: 0.035 };
/** A piston that has stopped with this much of its way left, in metres, counts as at its end. */
const SHORT = 0.04;
/** A cable gives this much more than the distance it was fitted over, in metres. */
const SLACK = 0.5;
/** Metres a second that count as a blow to the bell. Untouched it hangs perfectly still. */
const STRUCK = 0.05;
/** Metres a second off its path that count as a touch of the ball. Falling alone it stays on it to a hundredth of that. */
const TURNED = 1e-3;
/** The same for a knock. Driving and swinging change nothing's speed so much more from one step to the next. */
const KNOCKED = 0.2;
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

/** Something hit something: what it was, how heavy, and how much its speed changed, in metres a second. */
export interface Knock {
  on: 'wheel' | 'part' | 'crate';
  kg: number;
  blow: number;
}

/** Whatever moves about, with how fast it went and how much that changed in the last step. */
interface Mover extends Omit<Knock, 'blow'> {
  body: RAPIER.RigidBody;
  speed: number;
  change: number;
}

/** Where two bodies meet that can turn or slide against each other. */
interface Shaft {
  /** The motors that turn it, where two can meet end to end, or the piston that pushes it. */
  motors: number[];
  slides: boolean;
  joint: RAPIER.UnitImpulseJoint;
  from: RAPIER.RigidBody;
  to: RAPIER.RigidBody;
  /** As seen by `from`. */
  axis: Vec;
  /** Where it was built, which both bodies see alike. */
  at: Vec;
  /** Keeps it as it is while a piston, or a motor in the holding gear, gets no power. */
  lock: RAPIER.ImpulseJoint | null;
  /** Which end a piston is at: all the way out, all the way in, or neither. */
  end: -1 | 0 | 1;
}

const vec = (v: Vec): { x: number; y: number; z: number } => ({ x: v[0], y: v[1], z: v[2] });
const tuple = (v: { x: number; y: number; z: number }): Vec => [v.x, v.y, v.z];
const whereIs = (o: RAPIER.RigidBody): Pose => ({ at: tuple(o.translation()), turn: o.rotation() });

/** Where two bodies are to turn or slide against each other, by the parts, or heads of pistons, that meet there. */
interface Meeting extends Pick<Shaft, 'motors' | 'slides'> {
  a: number;
  b: number;
  at: Vec;
  out: Vec;
}

/** Whether two bodies can still move when they meet in both of these: shafts in line, or pistons that push them apart the same way. `swapped` is when `a` in one is `b` in the other. */
function together(p: Meeting, q: Meeting, swapped: boolean): boolean {
  if (p.slides && q.slides) return dot(p.out, q.out) === (swapped ? -1 : 1);
  const apart = sub(q.at, p.at);
  return p.slides === q.slides && p.out.every((n, i) => (n !== 0 ? q.out[i] !== 0 : apart[i] === 0));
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
  /** By place in the blueprint's list of parts. Only motors and pistons warm up, only batteries run down. */
  readonly temps: number[];
  readonly charge: number[];
  readonly amps: number[];
  readonly burnt = new Set<number>();
  /** Turns of a motor's shaft, in radians a second, or how fast a piston's head goes out, in metres a second. */
  readonly speeds: number[];
  /** How far out a piston's head is, in metres. */
  readonly reach: number[];
  /** How far each eye sees, in metres, up to its range when there is nothing. */
  readonly sees: number[];
  /** Motors whose shaft and casing are held together somewhere else too, so they can't turn. The same goes for pistons. */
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
  /**
   * How much the last step changed the bell's speed, or the ball's, in metres a second. A blow does that at once,
   * a swing or a fall hardly.
   */
  blow = 0;
  /** How far the ball is from where the machine last touched it, in metres along the ground, or null once it has come down. */
  flight: number | null = null;
  /** The longest flight that came down on anything but the machine, which may hit the ball again and again. */
  flown = 0;
  /** Where the ball was when the machine last touched it, until it comes down, and where the longest flight did. */
  struckAt: Vec | null = null;
  landed: Vec | null = null;
  /** The hardest knock of the last step. */
  knock: Knock | null = null;
  /** Something fell off the edge of the yard. */
  lost = false;
  /** How far the whole build was lowered to stand on the floor, in metres. */
  readonly lowered: number;

  private readonly world: RAPIER.World;
  private readonly bodyOf: RAPIER.RigidBody[];
  /** The shaft of each piston that can move. */
  private readonly strokes = new Map<number, Shaft>();
  private readonly startOf: Pose[];
  private readonly shafts: Shaft[] = [];
  private readonly bodies: RAPIER.RigidBody[];
  /** Bodies joined by shafts, however many are in between. */
  private readonly wholes: RAPIER.RigidBody[][];
  private readonly tyres: RAPIER.Collider[] = [];
  /** The shape of each eye, which it doesn't see itself. */
  private readonly eyes = new Map<number, RAPIER.Collider>();
  /** Every body with a wheel in it. */
  private readonly rolling: RAPIER.RigidBody[];
  private readonly crates: RAPIER.RigidBody[];
  private readonly movers: Mover[];
  private readonly bell: RAPIER.RigidBody | null;
  private swing = 0;
  private readonly teed: { ball: RAPIER.RigidBody; tee: RAPIER.RigidBody } | null;
  /** How fast the ball should fly on. */
  private path: Vec = [0, 0, 0];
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

  /** `rim` is how high the bell hangs, and `far` how far the ball should fly, or null for a yard without one. */
  constructor(private readonly blueprint: Blueprint, private readonly gap = gaps[0]!, readonly rim: number | null = null, readonly far: number | null = null) {
    const all = blueprint.parts;
    this.temps = all.map(() => AIR_TEMP);
    this.charge = all.map(() => 1);
    this.amps = all.map(() => 0);
    this.speeds = all.map(() => 0);
    this.reach = all.map(() => 0);
    this.sees = all.map(() => 0);
    this.volts = all.map(() => null);
    const world = (this.world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }));
    world.timestep = DT;
    world.numSolverIterations = 8;
    this.addGround();

    const lowest = Math.min(...all.flatMap((p) => cellsOf(p).map((c) => c[1])));
    // Shapes are a little smaller than their cells, and a heavy machine dropped even that far may hop.
    this.lowered = all.length > 0 ? lowest * CELL + GAP : 0;

    // Whatever is held fast is one body, however many parts it has. A piston's head counts as a part, after all the others.
    const joined = contacts(all);
    const heads = new Map(all.flatMap((p, i) => (p.kind === 'piston' ? [i] : [])).map((i, n) => [i, all.length + n]));
    const group = Array.from({ length: all.length + heads.size }, (_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
    /** Which of a part's two halves is held there. */
    const held = (i: number, { pushers }: Contact): number => (pushers.includes(i) ? heads.get(i)! : i);
    for (const c of joined) if (c.turners.length === 0) group[root(held(c.b, c))] = root(held(c.a, c));
    const bodies = new Map<number, RAPIER.RigidBody>();
    const bodyFor = (i: number): RAPIER.RigidBody => {
      let body = bodies.get(root(i));
      if (!body) {
        // Its own frame is the yard's, so a part's place in it is where it started.
        body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setAngularDamping(0.05));
        bodies.set(root(i), body);
      }
      return body;
    };
    this.startOf = all.map((p) => {
      const at = sub(cellMiddle(p.at), [0, this.lowered, 0]);
      return { at, turn: quaternionOf(p.turn) };
    });
    this.bodyOf = all.map((p, i) => {
      const body = bodyFor(i);
      if (p.kind === 'piston') {
        this.addPiston(i, body, bodyFor(heads.get(i)!));
        return body;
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
      if (p.kind === 'eye') this.eyes.set(i, collider);
      return body;
    });
    this.bodies = [...bodies.values()];

    const meetings: Meeting[] = [
      ...joined.filter((c) => c.turners.length > 0).map((c) => ({ a: held(c.a, c), b: held(c.b, c), at: c.cell, out: c.out, motors: c.turners.filter((i) => driven(all[i]!.kind)), slides: false })),
      ...[...heads].map(([i, head]) => ({ a: i, b: head, at: add(all[i]!.at, turns[all[i]!.turn]!.y), out: turns[all[i]!.turn]!.y, motors: [i], slides: true })),
    ];
    const weight = weightOf(blueprint);
    meetings.forEach((meeting, n) => {
      const { a, b, at, out, motors, slides } = meeting;
      if (root(a) === root(b)) {
        for (const i of motors) this.locked.add(i);
        return;
      }
      for (const other of meetings.slice(0, n)) {
        const samePair = (root(other.a) === root(a) && root(other.b) === root(b)) || (root(other.a) === root(b) && root(other.b) === root(a));
        if (samePair && !together(meeting, other, root(other.a) !== root(a))) for (const i of [...motors, ...other.motors]) this.locked.add(i);
      }
      const middle = add(sub(cellMiddle(at), [0, this.lowered, 0]), scale(out, CELL / 2));
      const anchor = vec(middle);
      const [from, to] = [bodyFor(a), bodyFor(b)];
      const joint = world.createImpulseJoint(RAPIER.JointData[slides ? 'prismatic' : 'revolute'](anchor, anchor, vec(out)), from, to, true) as RAPIER.UnitImpulseJoint;
      if (slides) joint.setLimits(-GAP, piston.stroke + GAP);
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      // Bearings rub a little. Without that, a heavy cart creeps off by itself on level ground.
      joint.setMotorMaxForce(Math.max(BEARING, BEARING_PER_KG * weight));
      joint.configureMotorVelocity(0, FIRM);
      const shaft: Shaft = { motors, slides, joint, from, to, axis: out, at: middle, lock: null, end: slides ? -1 : 0 };
      this.shafts.push(shaft);
      if (slides) this.strokes.set(motors[0]!, shaft);
      // Locked while it strains against something, it needs more rounds to settle, or it pushes the machine along.
      if (motors.some((i) => keepsStill(all[i]!))) for (const body of [from, to]) body.setAdditionalSolverIterations(16);
    });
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
    this.movers = [
      ...this.bodies.map((body): Mover => {
        const its = all.filter((_, i) => this.bodyOf[i] === body);
        return { body, on: its.length > 0 && its.every((p) => p.kind === 'wheel') ? 'wheel' : 'part', kg: its.reduce((sum, p) => sum + parts[p.kind].mass, 0) || piston.headMass, speed: 0, change: 0 };
      }),
      ...this.crates.map((body): Mover => ({ body, on: 'crate', kg: crate.mass, speed: 0, change: 0 })),
    ];
    this.bell = rim === null ? null : this.hangBell(rim);
    this.teed = far === null ? null : this.teeUp();
    this.cableLength = blueprint.cables.map((_, i) => this.cableSpan(i) + SLACK);
    this.along = all.map((_, i) => this.middle(i)[0]);
    this.lookAhead();
  }

  /** Its casing in one body, and its head on a rod in the other. */
  private addPiston(i: number, casing: RAPIER.RigidBody, head: RAPIER.RigidBody): void {
    const { at, turn } = this.startOf[i]!;
    const out = turns[this.blueprint.parts[i]!.turn]!.y;
    const put = (shape: RAPIER.ColliderDesc, from: number, to: number, mass: number, body: RAPIER.RigidBody): void =>
      void this.world.createCollider(shape.setTranslation(...add(at, scale(out, (from + to) / 2))).setRotation(turn).setMass(mass).setFriction(0.5).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply), body);
    const slab = (from: number, to: number): RAPIER.ColliderDesc => RAPIER.ColliderDesc.roundCuboid(CELL / 2 - GAP - ROUND, (to - from) / 2 - ROUND, CELL / 2 - GAP - ROUND, ROUND);
    const [bottom, top] = [GAP - CELL / 2, 1.5 * CELL - GAP];
    const under = top - piston.thick;
    put(slab(bottom, under - GAP).setCollisionGroups((ROD.casing << 16) | (0xffff & ~ROD.itself)), bottom, under - GAP, parts.piston.mass - piston.headMass, casing);
    put(slab(under, top), under, top, piston.headMass, head);
    put(RAPIER.ColliderDesc.cylinder((under - bottom) / 2, ROD.radius).setCollisionGroups((ROD.itself << 16) | (0xffff & ~ROD.casing)), bottom, under, 0, head);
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
    return this.bell && whereIs(this.bell);
  }

  /** The tee is as loose as the ball on it, or it would stop whatever comes for them. */
  private teeUp(): { ball: RAPIER.RigidBody; tee: RAPIER.RigidBody } {
    const { world } = this;
    const put = (shape: RAPIER.ColliderDesc, mass: number, y: number): RAPIER.RigidBody => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(ball.x, y, ball.z).setAngularDamping(0.5));
      world.createCollider(shape.setMass(mass).setFriction(0.5), body);
      return body;
    };
    const { height, radius, mass } = tee;
    const round = RAPIER.ColliderDesc.ball(ball.radius).setRestitution(ball.bounce).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    return { tee: put(RAPIER.ColliderDesc.cylinder(height / 2, radius), mass, height / 2), ball: put(round, ball.mass, height + ball.radius) };
  }

  ballAt(): Pose | null {
    return this.teed && whereIs(this.teed.ball);
  }

  teeAt(): Pose | null {
    return this.teed && whereIs(this.teed.tee);
  }

  /** The ball flew as far as it should. */
  get beaten(): boolean {
    return this.far !== null && this.flown >= this.far;
  }

  /** Follows the ball from the machine's last touch to the first of anything else, or, off the edge, to as low as the ground is. */
  private follow({ ball: body, tee }: { ball: RAPIER.RigidBody; tee: RAPIER.RigidBody }): void {
    const [now, at] = [tuple(body.linvel()), tuple(body.translation())];
    // Rapier pairs up what is only near, and forgets how hard the ground pushed as soon as the ball is off it.
    // But whatever touched the ball did turn it off its path.
    this.blow = Math.hypot(...sub(now, add(this.path, [0, -GRAVITY * DT, 0])));
    let [struck, held] = [false, false];
    const shape = body.collider(0);
    this.world.contactPairsWith(shape, (other) => {
      const { handle } = other.parent() ?? {};
      const mine = this.bodies.some((o) => o.handle === handle);
      if (!mine && handle !== tee.handle) return;
      this.world.contactPair(shape, other, (touch) => {
        for (let i = 0; i < touch.numContacts(); i++) {
          if (touch.contactImpulse(i) <= 0) continue;
          struck ||= mine;
          held ||= !mine;
        }
      });
    });
    if (struck) this.struckAt = at;
    this.flight = this.struckAt && Math.hypot(at[0] - this.struckAt[0], at[2] - this.struckAt[2]);
    const down = (this.blow > TURNED && !held) || at[1] - ball.radius < groundAt(at[0]);
    if (this.flight !== null && down && !struck) {
      if (this.flight > this.flown) [this.flown, this.landed] = [this.flight, at];
      this.struckAt = this.flight = null;
    }
    this.path = scale(now, 1 - ball.drag * Math.hypot(...now) * DT);
    body.setLinvel(vec(this.path), false);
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
    this.lookAhead();
    this.blueprint.cables.forEach((_, i) => {
      if (!this.unplugged.has(i) && this.cableSpan(i) > this.cableLength[i]!) this.unplugged.add(i);
    });
    if (this.bell) {
      const speed = Math.hypot(...tuple(this.bell.linvel()));
      this.blow = Math.abs(speed - this.swing);
      this.swing = speed;
      this.rung ||= speed > STRUCK;
    }
    if (this.teed) this.follow(this.teed);
    this.listen();
    // Asking after every part is slow, and none gets far in so few steps.
    if (this.steps++ % LOOK === 0) this.lookAcross();
    // A machine stops falling all at once, or it would end up in pieces.
    for (const whole of [...this.wholes, ...[...this.crates, ...Object.values(this.teed ?? {})].map((o) => [o])]) {
      if (!whole[0]!.isEnabled() || whole.some((o) => o.worldCom().y >= LOST)) continue;
      for (const body of whole) body.setEnabled(false);
      this.lost ||= this.bodies.includes(whole[0]!);
    }
  }

  /** A motor pushes on for many steps and a knock doesn't, so it shows in how much more a speed changed than the step before. */
  private listen(): void {
    this.knock = null;
    for (const m of this.movers) {
      const speed = Math.hypot(...tuple(m.body.linvel()));
      const change = Math.abs(speed - m.speed);
      const blow = change - m.change;
      m.speed = speed;
      m.change = change;
      if (blow > KNOCKED && (!this.knock || blow * m.kg > this.knock.blow * this.knock.kg)) this.knock = { on: m.on, kg: m.kg, blow };
    }
  }

  /**
   * Straight on from the middle of each lens, to whatever is there, the machine's own parts too. The ray starts inside
   * the eye: the ground is only a surface, and from a lens pressed against it a ray would start below it.
   */
  private lookAhead(): void {
    for (const [i, itself] of this.eyes) {
      const { at, turn } = this.poseOf(i);
      const way = spin(turn, [0, 1, 0]);
      const ray = new RAPIER.Ray(vec(at), vec(way));
      let far = eye.range + CELL / 2;
      if (this.steps > 0) far = this.world.castRay(ray, far, true, undefined, undefined, itself)?.timeOfImpact ?? far;
      // Before its first step the engine has no list of what is where.
      else {
        this.world.forEachCollider((c) => {
          const hit = c.handle === itself.handle ? -1 : c.castRay(ray, far, true);
          if (hit >= 0) far = hit;
        });
      }
      this.sees[i] = Math.min(eye.range, Math.max(0, far - CELL / 2));
    }
  }

  /** Whether an eye lets power through now. */
  lets(i: number): boolean {
    const { near = 0, clear = false } = this.blueprint.parts[i]!;
    return this.sees[i]! < eye.near[near]! !== clear;
  }

  /** How far the eyes with this number see, by the nearest thing in front of any. */
  look(number: number): number {
    return Math.min(eye.range, ...[...this.eyes.keys()].filter((i) => this.blueprint.parts[i]!.number === number).map((i) => this.sees[i]!));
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

  private pull(i: number): number {
    return pullOf(this.blueprint.parts[i]!);
  }

  private rub(i: number): number {
    return rubOf(this.blueprint.parts[i]!);
  }

  private ohms(i: number): number {
    return ohmsOf(this.blueprint.parts[i]!.kind);
  }

  /** All but the burnt, and the pistons that got to the end they are going to. */
  private runningOn(feed: Feed): Feed['motors'] {
    // One that is held somewhere else too has no stroke, and stays all the way in.
    const end = (i: number): number => this.strokes.get(i)?.end ?? (this.blueprint.parts[i]!.kind === 'piston' ? -1 : 0);
    return feed.motors.filter(({ part, sign }) => !this.burnt.has(part) && end(part) !== sign * this.facing(part));
  }

  private facing(i: number): 1 | -1 {
    return this.blueprint.parts[i]!.reversed ? -1 : 1;
  }

  private chargedIn(feed: Feed): number[] {
    return feed.batteries.filter((i) => this.charge[i]! > 0);
  }

  /** Works out the volts across every motor. */
  private wire(position: (part: number) => Position): void {
    const all = this.blueprint.parts;
    const stands = (i: number): Position => (all[i]!.kind === 'eye' ? (this.lets(i) ? 1 : 0) : position(i));
    const now = all.map((p, i) => (switches(p.kind) ? stands(i) : '')).join() + [...this.unplugged].join();
    if (now !== this.traced) {
      this.traced = now;
      this.network = trace(this.blueprint, this.blueprint.cables.filter((_, i) => !this.unplugged.has(i)), stands);
    }
    this.volts.fill(null);
    this.shorted = false;
    for (const feed of this.network.feeds) {
      const charged = this.chargedIn(feed).length;
      if (charged === 0) continue;
      this.shorted ||= feed.shorted;
      const running = this.runningOn(feed).map(({ part, sign }) => ({ part, sign: (sign * this.facing(part)) as 1 | -1, backVolts: this.speeds[part]! * this.pull(part), ohms: this.ohms(part) }));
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
        holds ||= !volts && keepsStill(this.blueprint.parts[i]!);
        rub += this.rub(i);
        speed = this.speeds[i]!;
        if (volts == null) continue;
        stalled += (volts * this.pull(i)) / this.ohms(i);
        slope += this.pull(i) ** 2 / this.ohms(i);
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
    const there = shaft.slides ? spin(back, sub(add(tuple(shaft.from.translation()), spin(from, shaft.at)), tuple(shaft.to.translation()))) : shaft.at;
    const asBuilt = RAPIER.JointData.fixed(vec(shaft.at), { w: 1, x: 0, y: 0, z: 0 }, vec(there), times(back, from));
    shaft.lock = this.world.createImpulseJoint(asBuilt, shaft.from, shaft.to, true);
  }

  /** Reads how fast everything turns now, and the current, charge and heat that go with it. */
  private meter(): void {
    const all = this.blueprint.parts;
    for (const shaft of this.shafts) {
      const { motors, slides, from, to, axis, lock, at } = shaft;
      if (motors.length === 0) continue;
      if (slides) {
        const [i] = motors as [number];
        const out = spin(from.rotation(), axis);
        const [start, now] = [from, to].map((o) => add(tuple(o.translation()), spin(o.rotation(), at))) as [Vec, Vec];
        this.reach[i] = dot(sub(now, start), out);
        this.speeds[i] = lock ? 0 : dot(sub(tuple(to.velocityAtPoint(vec(now))), tuple(from.velocityAtPoint(vec(now)))), out);
        // Held there, it gives a little, which must not switch it on again.
        if (lock) continue;
        shaft.end = this.reach[i]! >= piston.stroke ? 1 : this.reach[i]! <= 0 ? -1 : 0;
        // Others beside it that locked a little early can hold it just short of its end, where it would burn out.
        const way = Math.sign(this.volts[i] ?? 0) as 1 | 0 | -1;
        const left = way > 0 ? piston.stroke - this.reach[i]! : this.reach[i]!;
        if (way !== 0 && left < SHORT && Math.abs(this.speeds[i]!) < 0.005) shaft.end = way;
        continue;
      }
      const speed = lock ? 0 : dot(sub(tuple(to.angvel()), tuple(from.angvel())), spin(from.rotation(), axis));
      for (const i of motors) this.speeds[i] = speed;
    }
    all.forEach((p, i) => {
      if (!driven(p.kind)) return;
      const volts = this.volts[i];
      const amps = volts == null ? 0 : (volts - this.speeds[i]! * this.pull(i)) / this.ohms(i);
      this.amps[i] = amps;
      const watts = amps ** 2 * this.ohms(i) - motor.cooling * (this.temps[i]! - AIR_TEMP);
      this.temps[i] = this.temps[i]! + (watts / motor.heatCapacity) * DT;
    });
    for (const feed of this.network.feeds) {
      const charged = this.chargedIn(feed);
      const drawn = feed.shorted
        ? (battery.volts / battery.ohms) * charged.length
        : this.runningOn(feed).reduce((sum, { part, sign }) => sum + sign * this.facing(part) * this.amps[part]!, 0);
      for (const i of feed.batteries) this.amps[i] = 0;
      for (const i of charged) {
        this.amps[i] = drawn / charged.length;
        this.charge[i] = Math.min(1, Math.max(0, this.charge[i]! - (this.amps[i]! * battery.volts * DT) / battery.joules));
      }
    }
    all.forEach((p, i) => driven(p.kind) && this.temps[i]! > motor.maxTemp && this.burnt.add(i));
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
    return whereIs(this.crates[i]!);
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
