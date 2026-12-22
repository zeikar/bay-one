import * as THREE from 'three';
import type { Blueprint } from '../sim/blueprint';
import type { Run } from '../sim/run';
import { START_X } from '../sim/run';
import { CarModel } from './carModel';
import { Garage } from './garage';
import { Outside } from './outside';
import { Puffs } from './puffs';
import { palette } from './shapes';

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
    this.scene.add(this.garage.root, this.outside.root, this.puffs.root);
  }

  showCar(b: Blueprint): void {
    if (this.car) {
      this.scene.remove(this.car.root);
      this.car.dispose();
    }
    this.car = new CarModel(b);
    this.car.park(START_X, b);
    this.scene.add(this.car.root);
    this.puffs.clear();
    this.outside.layBridge();
  }

  setCovered(pixels: number): void {
    this.covered = pixels;
  }

  /** Follows the run when there is one, and otherwise stays in the garage. `snap` skips the glide. */
  render(run: Run | null, dt: number, snap = false): void {
    if (run && this.car) {
      this.car.place(run.bodyPose, run.rearPose, run.frontPose);
      this.car.showHeat(run.temp, run.burnt);
      if (run.bridgeDown) this.outside.dropBridge(dt);
      this.puff(run, dt);
    }
    this.puffs.update(dt);
    this.aim(run, dt, snap);
    this.renderer.render(this.scene, this.camera);
  }

  private puff(run: Run, dt: number): void {
    this.untilPuff -= dt;
    if (this.untilPuff > 0) return;
    const hot = run.temp / run.car.motor.maxTemp;
    if (run.burnt || hot > 0.75) {
      const at = this.car!.motorPosition();
      this.puffs.add(at, run.burnt ? 0x3a3835 : 0xd9d9d4, run.burnt ? 1.1 : 0.5, new THREE.Vector3(-0.3, 1.3, 0), 1.3);
      this.untilPuff = 0.06;
    } else if (run.slip > 1.5 && !run.report) {
      const { x, y } = run.rearPose;
      this.puffs.add(new THREE.Vector3(x - 0.1, y - run.car.wheelRadius + 0.05, 0.6), palette.track, 0.7, new THREE.Vector3(-2, 0.7, 0), 0.6);
      this.untilPuff = 0.04;
    }
  }

  private aim(run: Run | null, dt: number, snap: boolean): void {
    const w = innerWidth;
    const h = innerHeight;
    const clear = h - this.covered;
    const target = run ? new THREE.Vector3(run.bodyPose.x + 1.6, run.bodyPose.y + 1.5, 0) : new THREE.Vector3(START_X - 0.3, 1.7, 0);
    this.focus.lerp(target, snap ? 1 : 1 - Math.exp(-dt * 6));

    // Wide enough to show the garage from the sheet to the door, whatever the window's shape.
    const wide = run ? 8.5 : 7.6;
    const tall = run ? 5.2 : 4.7;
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
