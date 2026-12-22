import * as THREE from 'three';
import type { Blueprint, Placed } from '../sim/blueprint';
import { sizeOf } from '../sim/layout';
import { wheels } from '../sim/parts';
import type { Run } from '../sim/run';
import { START_X } from '../sim/run';
import { CarModel } from './carModel';
import { Garage } from './garage';
import { Outside } from './outside';
import { partModel } from './partModels';
import { Puffs } from './puffs';
import { dispose, palette } from './shapes';

const LAND_SECONDS = 0.16;

/** Everything drawn. Reads the simulation, never changes it. */
export class Stage {
  readonly garage = new Garage();
  readonly outside = new Outside();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 260);
  private readonly sun = new THREE.DirectionalLight(0xfff1d6, 3);
  private readonly puffs = new Puffs();
  private readonly focus = new THREE.Vector3(START_X, 1.25, 0);
  private car: CarModel | null = null;
  private untilPuff = 0;
  private landing: { root: THREE.Group; to: number; t: number } | null = null;
  /** Height of the axles while the car stands in the garage. */
  private axleY = 0;
  private held: { root: THREE.Group; key: string } | null = null;
  private readonly outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 0.62)), new THREE.LineBasicMaterial({ color: 0xffffff }));
  private readonly ray = new THREE.Raycaster();
  /** Pixels at the bottom of the window covered by the board. */
  private covered = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.sky, 40, 120);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 60 });
    this.scene.add(new THREE.HemisphereLight(0xe4f2f5, 0x9a8f74, 1.9), this.sun, this.sun.target);
    this.scene.add(this.garage.root, this.outside.root, this.puffs.root, this.outline);
    this.outline.visible = false;
  }

  showCar(b: Blueprint): void {
    if (this.car) {
      this.scene.remove(this.car.root);
      this.car.dispose();
    }
    this.car = new CarModel(b);
    this.landing = null;
    this.car.park(START_X, b);
    this.scene.add(this.car.root);
    this.axleY = wheels[b.wheels].radius;
    this.puffs.clear();
    this.outside.layBridge();
  }

  /** Where a point of the window lies on the parked car, seen square from the side. */
  toCar(clientX: number, clientY: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.15), new THREE.Vector3());
    return hit && { x: hit.x - START_X, y: hit.y - this.axleY };
  }

  /** Shows a part in hand: standing where it would go, or loose at the pointer when it has no place. */
  hold(part: Pick<Placed, 'part' | 'size'> | null, x = 0, y = 0, fits = false): void {
    const key = part ? `${part.part} ${part.size}` : '';
    if (this.held && this.held.key !== key) {
      this.scene.remove(this.held.root);
      dispose(this.held.root);
      this.held = null;
    }
    if (!part) return;
    if (!this.held) {
      this.held = { root: partModel(part).root, key };
      this.scene.add(this.held.root);
    }
    this.held.root.position.set(START_X + x, this.axleY + y, fits ? 0 : 0.7);
    this.held.root.rotation.z = fits ? 0 : 0.12;
  }

  /** Drops the car's `i`th part the last few centimetres into its place. */
  land(i: number): void {
    const root = this.car?.parts[i];
    if (root && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.landing = { root, to: root.position.y, t: 0 };
  }

  /** Lets the parts behind the near wheels be seen. */
  seeThroughWheels(on: boolean): void {
    this.car?.fadeNearWheels(on);
  }

  /** Draws a box around one part of the parked car. */
  mark(p: Placed | null): void {
    this.outline.visible = p !== null;
    if (!p) return;
    const { w, h } = sizeOf(p);
    this.outline.position.set(START_X + p.x, this.axleY + p.y + h / 2, 0);
    this.outline.scale.set(w + 0.04, h + 0.04, 1);
  }

  setCovered(pixels: number): void {
    this.covered = pixels;
  }

  /** Follows the run when there is one, and otherwise stays in the garage. `snap` skips the glide. */
  render(run: Run | null, dt: number, snap = false): void {
    if (run && this.car) {
      this.car.place(run.bodyPose, run.rearPose, run.frontPose);
      this.car.showHeat(run);
      if (run.bridgeDown) this.outside.dropBridge(dt);
      this.puff(run, dt);
    }
    if (this.landing) {
      const l = this.landing;
      l.t = Math.min(1, l.t + dt / LAND_SECONDS);
      l.root.position.y = l.to + 0.14 * (1 - l.t ** 2);
      if (l.t === 1) this.landing = null;
    }
    this.puffs.update(dt);
    this.aim(run, dt, snap);
    this.renderer.render(this.scene, this.camera);
  }

  private puff(run: Run, dt: number): void {
    this.untilPuff -= dt;
    if (this.untilPuff > 0) return;
    let smoking = false;
    run.temps.forEach((temp, i) => {
      const burnt = run.burnt[i]!;
      if (!burnt && temp / run.car.motors[i]!.maxTemp <= 0.75) return;
      smoking = true;
      this.puffs.add(this.car!.topOfMotor(i), burnt ? 0x3a3835 : 0xd9d9d4, burnt ? 1.1 : 0.5, new THREE.Vector3(-0.3, 1.3, 0), 1.3);
    });
    if (smoking) {
      this.untilPuff = 0.06;
    } else if (run.slip > 1.5 && !run.report) {
      const { x, y } = run.car.motors.some((m) => m.axle === 'rear') ? run.rearPose : run.frontPose;
      this.puffs.add(new THREE.Vector3(x - 0.1, y - run.car.wheelRadius + 0.05, 0.6), palette.track, 0.7, new THREE.Vector3(-2, 0.7, 0), 0.6);
      this.untilPuff = 0.04;
    }
  }

  private aim(run: Run | null, dt: number, snap: boolean): void {
    const w = innerWidth;
    const h = innerHeight;
    const clear = h - this.covered;
    const target = run ? new THREE.Vector3(run.bodyPose.x + 1.6, run.bodyPose.y + 1.5, 0) : new THREE.Vector3(START_X, 1.15, 0);
    this.focus.lerp(target, snap ? 1 : 1 - Math.exp(-dt * 6));

    // Close to the car while it is being built, and back far enough to see the road once it is out.
    const wide = run ? 8.5 : 3.6;
    const tall = run ? 5.2 : 2.9;
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const distance = Math.max((tall * h) / clear, (wide * h) / w) / (2 * half);
    this.camera.position.set(this.focus.x + distance * 0.12, this.focus.y + distance * 0.13, distance);
    this.camera.lookAt(this.focus);
    this.camera.aspect = w / h;
    // Centres the view in what the board leaves uncovered.
    this.camera.setViewOffset(w, h, 0, this.covered / 2, w, h);
    this.sun.target.position.copy(this.focus);
    this.sun.position.copy(this.focus).add(new THREE.Vector3(9, 15, 12));

    if (this.renderer.domElement.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.renderer.domElement.height !== Math.floor(h * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
    }
  }
}
