import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Blueprint, Placed } from '../sim/blueprint';
import { cellsOf, filled } from '../sim/blueprint';
import type { Spot } from '../sim/build';
import { faceOf, pick, STAND, standFree } from '../sim/build';
import type { Vec } from '../sim/grid';
import { add, directions, key, quaternionOf } from '../sim/grid';
import type { Kind } from '../sim/parts';
import { AIR_TEMP, CELL, eye, kinds, motor } from '../sim/parts';
import type { Position } from '../sim/power';
import type { Pose, World } from '../sim/world';
import { cellMiddle, ORIGIN } from '../sim/world';
import { groundAt } from '../sim/yard';
import type { Brick } from './bricks';
import { brick, Cable, ghost, portraits, Studio } from './bricks';
import { Garage } from './garage';
import { Outside } from './outside';
import { Puffs } from './puffs';
import { mesh, paint, palette } from './shapes';

/** One end of a cable: the part it is plugged into, and the socket as that part sees it. */
interface Socket {
  part: number;
  at: THREE.Vector3;
  out: THREE.Vector3;
}

type Joined = { cable: Cable; ends: [Socket, Socket] };

const stillness = matchMedia('(prefers-reduced-motion: reduce)');
const vector = (v: Vec): THREE.Vector3 => new THREE.Vector3(...v);

/** How far above the floor the camera looks. */
const MIDDLE = 0.62;
/** Metres from the machine that the camera may go, but for a bell that hangs too high for that. */
const FARTHEST = 14;
/** Seconds that the camera stays on where the ball came down. */
const LINGER = 1.4;
/** How far from its middle the picture shows a flying ball and the machine, as shares of what there is to the sides, down and up. The levers are at the bottom. */
const FRAME = { side: 0.78, down: 0.3, up: 0.6 };
/** Pixels from the left that the ball stays clear of in a wide window, where the batteries and motors are listed. */
const LISTED = 320;
/** Metres that the camera may go back for the ball. */
const RETREAT = 45;
/** Where the camera goes to look out of the door: behind the machine, a little to its right. */
const BEHIND = { theta: -Math.PI / 2 + 0.28, phi: 1.3 };

/** Everything drawn. Reads the simulation, never changes it. */
export class Stage {
  readonly garage = new Garage();
  readonly pictures: Record<Kind, string>;
  readonly outside = new Outside();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 260);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight(0xfff1d6, 3);
  private readonly puffs = new Puffs();
  private readonly stand = new THREE.Group();
  private readonly machine = new THREE.Group();
  private readonly outlines: (THREE.LineSegments | THREE.Mesh)[] = [];
  private bricks: Brick[] = [];
  /** The parts they show. */
  private shown: readonly Placed[] = [];
  private cables: Joined[] = [];
  private readonly studio: Studio;
  private held: { root: THREE.Group; look: string } | null = null;
  private untilPuff = 0;
  /** Pixels at the bottom of the window covered by the board. */
  private covered = 0;
  private followed: THREE.Vector3 | null = null;
  /** Where the camera was when the machine went out. */
  private left: { at: THREE.Vector3; to: THREE.Vector3; aspect: number } | null = null;
  /** Whether there is something high outside to look at. */
  private high = false;
  private away = 0;
  /** How far round the camera goes meanwhile. */
  private swing = { theta: 0, phi: 0, back: 1 };
  /** How far the camera moved over to keep a flying ball in the picture, and how fast it does. */
  private readonly aside = { by: new THREE.Vector3(), speed: new THREE.Vector3() };
  /** Where the ball is or came down, and for how long that is still worth seeing. */
  private readonly flown = { at: new THREE.Vector3(), left: 0 };
  /** Whether the window was taller than wide. */
  private upright = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.studio = new Studio(this.renderer);
    this.pictures = portraits(this.studio, kinds);
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.sky, 45, 130);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, far: 60 });
    this.scene.add(new THREE.HemisphereLight(0xe4f2f5, 0x9a8f74, 1.9), this.sun, this.sun.target);
    this.scene.add(this.garage.root, this.outside.root, this.puffs.root, this.stand, this.machine);

    const top = STAND[1] * CELL;
    const iron = paint(palette.deepGreen, 0.2, 0.6);
    this.stand.position.set(ORIGIN[0], 0, ORIGIN[2]);
    this.stand.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, top, 16), iron, 0, top / 2, 0));
    this.stand.add(mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 24), iron, 0, top - 0.015, 0));
    this.stand.add(mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 32), iron, 0, 0.025, 0));

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = FARTHEST;
    this.controls.maxPolarAngle = 1.5;
    this.controls.target.set(ORIGIN[0], MIDDLE, ORIGIN[2]);
    this.goHome();
  }

  /** Back to the bay, seen from the front corner, high enough to see past the wheels. */
  goHome(): void {
    this.followed = null;
    const box = new THREE.Box3().setFromObject(this.machine);
    const [x, size] = box.isEmpty() ? [ORIGIN[0], 0] : [(box.min.x + box.max.x) / 2, Math.max(...box.getSize(new THREE.Vector3()).toArray())];
    this.controls.target.set(x, MIDDLE, ORIGIN[2]);
    // A narrow window or a big machine needs to stand further back.
    const back = Math.max(1, 1.15 / this.camera.aspect) * Math.max(1, size / 2);
    this.camera.position.set(x + 1.9 * back, MIDDLE + 2.55 * back, 2.45 * back);
  }

  /** Back to the bay, seen from where the player last looked at it. */
  comeBack(): void {
    if (!this.left || Math.abs(this.left.aspect - innerWidth / innerHeight) > 0.01) return this.goHome();
    this.followed = null;
    this.camera.position.copy(this.left.at);
    this.controls.target.copy(this.left.to);
  }

  showBuild(b: Blueprint): void {
    this.away = 0;
    this.flown.left = 0;
    this.aside.by.set(0, 0, 0);
    this.aside.speed.set(0, 0, 0);
    for (const o of this.outlines) o.visible = true;
    this.scrap(this.machine, this.bricks, this.cables);
    [this.bricks, this.cables] = this.assemble(b, this.machine);
    this.shown = b.parts;
    this.machine.position.y = 0;
    this.stand.visible = standFree(filled(b.parts));
    this.puffs.clear();
    this.controls.maxDistance = FARTHEST;
    this.outside.reset();
  }

  private assemble(b: Blueprint, into: THREE.Group): [Brick[], Joined[]] {
    const bricks = b.parts.map(brick);
    b.parts.forEach((p, i) => {
      const { root } = bricks[i]!;
      root.position.set(...cellMiddle(p.at));
      root.quaternion.copy(quaternionOf(p.turn));
      into.add(root);
    });
    const taken = filled(b.parts);
    const cables = b.cables.map(([i, j]): Joined => {
      const cable = new Cable();
      into.add(cable.root);
      return { cable, ends: [this.socket(b.parts, taken, i, j), this.socket(b.parts, taken, j, i)] };
    });
    this.layCables(bricks, cables);
    return [bricks, cables];
  }

  private scrap(root: THREE.Group, bricks: Brick[], cables: Joined[]): void {
    for (const { copper } of bricks) copper?.dispose();
    for (const { cable } of cables) cable.dispose();
    root.clear();
  }

  /** A machine by itself, seen as it stands in the bay. Not from within a frame, which would leave it in the window. */
  picture(b: Blueprint): string {
    const root = new THREE.Group();
    const [bricks, cables] = this.assemble(b, root);
    const taken = this.studio.take(root);
    this.scrap(root, bricks, cables);
    return taken;
  }

  /** Plugs into the bare face that looks most towards the other end, or up. */
  private socket(all: readonly Placed[], taken: Map<string, number>, part: number, other: number): Socket {
    const p = all[part]!;
    const to = vector(all[other]!.at).sub(vector(p.at)).normalize();
    let best = { score: -Infinity, cell: p.at, out: [0, 1, 0] as Vec };
    for (const cell of cellsOf(p)) {
      for (const out of directions) {
        if (taken.has(key(add(cell, out))) || ['pushing', 'blank'].includes(faceOf(p, cell, out))) continue;
        const score = vector(out).dot(to) + out[1] * 0.6;
        if (score > best.score) best = { score, cell, out };
      }
    }
    const back = new THREE.Quaternion().copy(quaternionOf(p.turn)).invert();
    // Off to one side of the bolt hole, towards the other end.
    const along = to.clone().projectOnPlane(vector(best.out)).setLength(0.045);
    const at = vector(best.cell).sub(vector(p.at)).multiplyScalar(CELL).addScaledVector(vector(best.out), CELL / 2).add(along);
    return { part, at: at.applyQuaternion(back), out: vector(best.out).applyQuaternion(back) };
  }

  private layCables(bricks = this.bricks, cables = this.cables): void {
    for (const { cable, ends } of cables) {
      const [a, b] = ends.map(({ part, at, out }) => {
        const { root } = bricks[part]!;
        return { at: at.clone().applyQuaternion(root.quaternion).add(root.position), out: out.clone().applyQuaternion(root.quaternion) };
      }) as [{ at: THREE.Vector3; out: THREE.Vector3 }, { at: THREE.Vector3; out: THREE.Vector3 }];
      cable.lay(a.at, a.out, b.at, b.out);
    }
  }

  private aimAt(clientX: number, clientY: number): THREE.Raycaster {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    return ray;
  }

  /** The face under a point of the window while building. */
  spotAt(all: readonly Placed[], clientX: number, clientY: number): Spot | null {
    const { origin, direction } = this.aimAt(clientX, clientY).ray;
    const from: Vec = [(origin.x - ORIGIN[0]) / CELL, (origin.y - ORIGIN[1]) / CELL - 0.5, (origin.z - ORIGIN[2]) / CELL];
    return pick(all, from, [direction.x, direction.y, direction.z]);
  }

  /** The part under a point of the window while the machine is out and moving. */
  partAt(clientX: number, clientY: number): number | null {
    const roots = this.bricks.map((b) => b.root);
    const hit = this.aimAt(clientX, clientY).intersectObjects(roots, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !roots.includes(o as THREE.Group)) o = o.parent;
    return o ? roots.indexOf(o as THREE.Group) : null;
  }

  /** Leaves a part and its cables out of the picture while it is being moved. Null puts everything back. */
  lift(part: number | null, rest: readonly Placed[]): void {
    this.stand.visible = standFree(filled(rest));
    this.bricks.forEach(({ root }, i) => (root.visible = i !== part));
    for (const { cable, ends } of this.cables) cable.root.visible = ends.every((e) => e.part !== part);
  }

  /** Shows a part where it would go. */
  hold(p: Placed | null): void {
    const look = `${p?.kind} ${p?.gear} ${p?.reversed} ${p?.near}`;
    if (this.held && this.held.look !== look) {
      this.scene.remove(this.held.root);
      this.held.root.traverse((o) => o instanceof THREE.Mesh && (o.material as THREE.Material).dispose());
      this.held = null;
    }
    if (!p) return;
    if (!this.held) {
      this.held = { root: ghost(p), look };
      this.scene.add(this.held.root);
    }
    this.held.root.position.set(...cellMiddle(p.at));
    this.held.root.quaternion.copy(quaternionOf(p.turn));
  }

  /** Draws a box around each of these parts, and one in a warning colour around those that lack something. */
  mark(marked: readonly Placed[], lacking: readonly Placed[] = []): void {
    for (const o of this.outlines.splice(0)) {
      this.scene.remove(o);
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    // How near things have to be for a picked eye.
    this.shown.forEach((p, i) => this.bricks[i]!.look?.(marked.includes(p) ? eye.near[p.near ?? 0]! : 0, false));
    for (const p of [...marked, ...lacking]) {
      const color = marked.includes(p) ? 0xffffff : 0xff4a26;
      const bounds = new THREE.Box3().setFromPoints(cellsOf(p).map((c) => vector(cellMiddle(c)))).expandByScalar(CELL / 2 + 0.012);
      const size = bounds.getSize(new THREE.Vector3());
      const shape = new THREE.BoxGeometry(size.x, size.y, size.z);
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(shape), new THREE.LineBasicMaterial({ color, depthTest: false }));
      const glow = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
      for (const o of [glow, lines]) {
        o.renderOrder = 1;
        bounds.getCenter(o.position);
        this.outlines.push(o);
        this.scene.add(o);
      }
    }
  }

  setCovered(pixels: number): void {
    this.covered = pixels;
  }

  /** Dust where something burnt or came loose. */
  smoke(at: Vec, color: number, size: number): void {
    this.puffs.add(vector(at), color, size, new THREE.Vector3(-0.15, 0.9, 0), 1.3);
  }

  /** The machine as it is now. `sink` is how much of the way down from the stand it still has to go. */
  showRun(b: Blueprint, world: World, position: (part: number) => Position, main: number, sink: number, dt: number): void {
    const { lowered } = world;
    // They would stay behind in the bay.
    for (const o of this.outlines) o.visible = false;
    const place = (root: THREE.Object3D, { at, turn }: Pose): void => {
      root.position.set(at[0], at[1] + lowered * sink, at[2]);
      root.quaternion.copy(turn);
    };
    b.parts.forEach((p, i) => {
      const { root, copper, shaft, stick, extend, look } = this.bricks[i]!;
      place(root, world.poseOf(i));
      if (copper) {
        const burnt = world.burnt.has(i);
        const heat = Math.min(1, Math.max(0, (world.temps[i]! - AIR_TEMP) / (motor.maxTemp - AIR_TEMP)));
        copper.color.setHex(burnt ? 0x1c1a19 : palette.copper);
        copper.emissive.setHex(0xff3a08);
        copper.emissiveIntensity = burnt ? 0 : heat ** 2 * 1.5;
      }
      if (shaft && p.kind === 'motor') shaft.rotation.y += world.speeds[i]! * dt;
      extend?.(world.reach[i]!);
      look?.(world.sees[i]!, world.lets(i));
      if (stick) stick.rotation.z = -0.5 * position(i);
    });
    this.outside.crates.forEach((g, i) => {
      const { at, turn } = world.crateAt(i);
      g.position.set(...at);
      g.quaternion.copy(turn);
    });
    this.high = (world.rim !== null || world.far !== null) && sink === 0;
    const hung = world.bellAt();
    if (hung) {
      this.outside.bell.position.set(...hung.at);
      this.outside.bell.quaternion.copy(hung.turn);
    }
    this.outside.showBall(world);
    this.cables.forEach(({ cable }, i) => (cable.root.visible = !world.unplugged.has(i)));
    this.layCables();
    this.stand.visible = this.stand.visible && sink > 0;

    this.untilPuff -= dt;
    if (this.untilPuff <= 0) {
      this.untilPuff = 0.07;
      world.temps.forEach((temp, i) => {
        const burnt = world.burnt.has(i);
        if (burnt ? temp > 60 : temp / motor.maxTemp > 0.75) this.smoke(world.middle(i), burnt ? 0x3a3835 : 0xd9d9d4, burnt ? 0.7 : 0.35);
      });
    }

    this.moveAside(-1);
    // The camera keeps its distance and goes where the machine goes.
    const now = vector(world.middle(main));
    // A machine that throws itself about must not take the bell out of the picture.
    if (world.rim !== null) now.y = groundAt(now.x);
    // Far enough to have the bell in the picture above the machine, and up enough to have both between the
    // gauges and the levers, which leave a narrow screen less room.
    const upright = this.camera.aspect < 1;
    const [far, up] = upright ? [3.3, 0.15] : [2.5, 0.11];
    const high = world.rim === null ? 0 : far * (world.rim + 0.9);
    this.controls.maxDistance = Math.max(FARTHEST, high * 1.2);
    if (this.followed) {
      const step = now.clone().sub(this.followed).multiplyScalar(1 - Math.exp(-dt * 8));
      this.followed.add(step);
      this.controls.target.add(step);
      this.camera.position.add(step);
    } else {
      this.left = { at: this.camera.position.clone(), to: this.controls.target.clone(), aspect: this.camera.aspect };
      this.followed = now;
      this.away = 1;
      this.upright = upright;
      // Behind the machine, so that its left is on the left and the road is ahead.
      const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
      this.swing = {
        theta: Math.atan2(Math.sin(BEHIND.theta - from.theta), Math.cos(BEHIND.theta - from.theta)),
        phi: BEHIND.phi - from.phi,
        back: Math.max(high, Math.min(FARTHEST, 1.73 * from.radius)) / from.radius,
      };
    }
    // A phone turned round on the way needs its distance anew.
    if (upright !== this.upright && this.away === 0 && this.controls.getDistance() < high) {
      this.camera.position.sub(this.controls.target).setLength(high).add(this.controls.target);
    }
    if (this.away === 0) this.upright = upright;
    // And steps back a little at first, to see where it is going.
    if (this.away > 0) {
      const step = stillness.matches ? this.away : Math.min(this.away, dt * 1.2);
      this.away -= step;
      const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
      from.radius *= this.swing.back ** step;
      from.theta += this.swing.theta * step;
      from.phi += this.swing.phi * step;
      this.camera.position.setFromSpherical(from.makeSafe()).add(this.controls.target);
    }
    if (high) {
      // Less so from nearby, or the machine would leave the picture at the bottom.
      const lift = this.followed.y + Math.max(MIDDLE, up * this.controls.getDistance()) - this.controls.target.y;
      this.controls.target.y += lift * (1 - this.away);
      this.camera.position.y += lift * (1 - this.away);
    }
    this.followBall(world, dt);
    this.moveAside(1);
  }

  private moveAside(way: 1 | -1): void {
    this.camera.position.addScaledVector(this.aside.by, way);
    this.controls.target.addScaledVector(this.aside.by, way);
  }

  /**
   * Turning after the ball would make players sick and lose the machine. So the camera keeps looking the same way and
   * only moves over, no further than it takes to have both in the picture, and back once the ball has come down.
   */
  private followBall(world: World, dt: number): void {
    const { flown, aside } = this;
    const ball = world.ballAt();
    if (!ball || stillness.matches) return;
    if (world.flight) {
      flown.at.set(...ball.at);
      flown.left = LINGER;
    } else flown.left -= dt;
    const goal = flown.left > 0 ? this.toSee([this.followed!, flown.at]) : new THREE.Vector3();
    // As a spring that never swings back, so it neither starts nor stops with a jerk.
    const firm = flown.left > 0 ? 25 : 3;
    aside.speed.addScaledVector(goal.sub(aside.by), firm ** 2 * dt).divideScalar((1 + firm * dt) ** 2);
    aside.by.addScaledVector(aside.speed, dt);
    const { x, y } = this.camera.position;
    aside.by.y = Math.max(aside.by.y, groundAt(x + aside.by.x) + 0.3 - y);
  }

  /** The shortest way for the camera to move, without turning, until all of these are in the picture, the last above all. */
  private toSee(points: THREE.Vector3[]): THREE.Vector3 {
    const { camera } = this;
    const eye = camera.quaternion.clone().invert();
    const seen = points.map((p) => p.clone().sub(camera.position).applyQuaternion(eye));
    const slope = Math.tan((camera.fov * Math.PI) / 360);
    const side = slope * camera.aspect * FRAME.side;
    const clear = camera.aspect > 1 ? THREE.MathUtils.clamp(1 - (2 * LISTED) / innerWidth, 0.02, FRAME.side) / FRAME.side : 1;
    const edges = [[0, side * clear, side], [1, slope * FRAME.down, slope * FRAME.up]] as const;
    // How far back both ends of every pair fit in.
    let back = 0;
    for (const [axis, low, high] of edges) {
      for (const p of seen) for (const q of seen) back = Math.max(back, (p.getComponent(axis) - q.getComponent(axis) + high * p.z + low * q.z) / (low + high));
    }
    const move = new THREE.Vector3(0, 0, Math.min(back, RETREAT));
    for (const [axis, low, high] of edges) {
      // One after the other, so when there is no room for all, it is the last that gets in.
      for (const p of seen) {
        const [at, away] = [p.getComponent(axis), move.z - p.z];
        move.setComponent(axis, Math.min(at + low * away, Math.max(at - high * away, move.getComponent(axis))));
      }
    }
    return move.applyQuaternion(camera.quaternion);
  }

  render(dt: number): void {
    const w = innerWidth;
    const h = innerHeight;
    const wanted = this.camera.aspect;
    this.camera.aspect = w / h;
    if (Math.abs(wanted - this.camera.aspect) > 0.01 && !this.followed) this.goHome();
    // Centres the view in what the board leaves uncovered.
    this.camera.setViewOffset(w, h, 0, this.covered / 2, w, h);
    this.controls.update(dt);
    this.camera.position.y = Math.max(groundAt(this.camera.position.x) + 0.15, this.camera.position.y);
    this.garage.showFrom(this.camera.position, this.controls.target, this.high && this.followed !== null);
    this.sun.target.position.copy(this.controls.target);
    this.sun.position.copy(this.controls.target).add(new THREE.Vector3(7, 13, 10));
    this.puffs.update(dt);
    const ratio = this.renderer.getPixelRatio();
    if (this.canvas.width !== Math.floor(w * ratio) || this.canvas.height !== Math.floor(h * ratio)) this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
  }
}
