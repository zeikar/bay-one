import * as THREE from 'three';
import type { Blueprint } from '../sim/blueprint';
import { AIR_TEMP, axleOf } from '../sim/car';
import { sizeOf } from '../sim/layout';
import { chassis, motors, wheels } from '../sim/parts';
import type { Pose, Run } from '../sim/run';
import { partModel } from './partModels';
import { box, dispose, mesh, paint, palette, tube } from './shapes';

const TRACK = 0.6;

/** The car as drawn. Its parts sit where the simulation puts their weight. */
export class CarModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly rear = new THREE.Group();
  private readonly front = new THREE.Group();
  /** What the wheels on the camera's side are painted with. */
  private readonly nearWheels: THREE.Material[] = [];
  /** In the order they are on the blueprint. */
  readonly parts: THREE.Group[] = [];
  /** In the order the motors are on the blueprint, like the run's temperatures. */
  private readonly windings: { material: THREE.MeshStandardMaterial; maxTemp: number; top: THREE.Vector3 }[] = [];

  constructor(b: Blueprint) {
    this.root.add(this.body, this.rear, this.front);
    this.addFrame(chassis[b.chassis].wheelbase / 2);
    this.addParts(b);
    for (const axle of [this.rear, this.front]) this.addWheels(axle, b.wheels);
  }

  private addFrame(half: number): void {
    const frame = paint(palette.yellow, 0.1, 0.45);
    const end = half + 0.08;
    for (const side of [-1, 1]) {
      const z = side * 0.36;
      const roof = side * 0.27;
      const line: [number, number, number][] = [
        [-end, 0.05, z],
        [end, 0.05, z],
        [end, 0.26, z],
        [0.42, 0.42, z],
        [0.12, 0.93, roof],
        [-0.36, 0.93, roof],
        [-end, 0.42, z],
        [-end, 0.05, z],
      ];
      for (let i = 1; i < line.length; i++) this.body.add(tube(line[i - 1]!, line[i]!, 0.026, frame));
      this.body.add(tube([-0.36, 0.93, roof], [-0.42, 0.05, z], 0.022, frame));
      this.body.add(tube([0.42, 0.42, z], [0.42, 0.05, z], 0.022, frame));
      for (const x of line) this.body.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), frame, ...x));
    }
    for (const [x, y, w] of [[-end, 0.05, 0.36], [end, 0.05, 0.36], [end, 0.26, 0.36], [0.12, 0.93, 0.27], [-0.36, 0.93, 0.27], [-end, 0.42, 0.36]] as const) {
      this.body.add(tube([x, y, -w], [x, y, w], 0.022, frame));
    }
    this.body.add(box(half * 2, 0.025, 0.66, paint(palette.darkSteel, 0.5, 0.5), 0, 0.03, 0));
    for (const x of [-half, half]) this.body.add(tube([x, 0, -TRACK], [x, 0, TRACK], 0.028, paint(palette.steel, 0.7, 0.35)));
  }

  private addParts(b: Blueprint): void {
    const half = chassis[b.chassis].wheelbase / 2;
    const gears = paint(palette.steel, 0.6, 0.4);
    const chain = paint(palette.darkSteel, 0.5, 0.5);
    // A stronger gear is a bigger one.
    const big = 0.07 + b.gear * 0.006;
    const turn = (x: number, y: number, radius: number): void => {
      const wheel = mesh(new THREE.CylinderGeometry(radius, radius, 0.04, 18), gears, x, y, 0.3);
      wheel.rotation.x = Math.PI / 2;
      this.body.add(wheel);
    };
    for (const p of b.parts) {
      const { root, winding } = partModel(p);
      root.position.set(p.x, p.y, 0);
      this.body.add(root);
      this.parts.push(root);
      if (p.part !== 'motor' || !winding) continue;
      const { h } = sizeOf(p);
      this.windings.push({ material: winding, maxTemp: motors[p.size].maxTemp, top: new THREE.Vector3(p.x, p.y + h, 0.1) });
      const axle = axleOf(p) === 'rear' ? -half : half;
      const y = p.y + h / 2;
      turn(p.x, y, 0.05);
      turn(axle, 0, big);
      for (const side of [-1, 1]) this.body.add(tube([p.x, y + side * 0.05, 0.3], [axle, side * big, 0.3], 0.008, chain));
    }
  }

  private addWheels(axle: THREE.Group, type: Blueprint['wheels']): void {
    const { radius } = wheels[type];
    const width = { road: 0.13, trail: 0.19, mud: 0.27 }[type];
    const lugs = { road: 0, trail: 16, mud: 14 }[type];
    const lug = { road: 0, trail: 0.02, mud: 0.045 }[type];
    for (const side of [-1, 1]) {
      const rubber = paint(palette.rubber, 0, 0.95);
      const rim = paint(palette.yellow, 0.1, 0.45);
      const hubPaint = paint(palette.darkSteel, 0.5, 0.5);
      if (side === 1) this.nearWheels.push(rubber, rim, hubPaint);
      const wheel = new THREE.Group();
      wheel.position.z = side * TRACK;
      const tyre = mesh(new THREE.CylinderGeometry(radius - lug, radius - lug, width, 32), rubber);
      const disc = mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.012, 24), rim);
      const hub = mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 12), hubPaint);
      for (const part of [tyre, disc, hub]) {
        part.rotation.x = Math.PI / 2;
        wheel.add(part);
      }
      // Holes in the rim, so a spinning wheel can be seen to spin.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const hole = mesh(new THREE.CylinderGeometry(radius * 0.1, radius * 0.1, width + 0.02, 10), rubber, Math.cos(a) * radius * 0.38, Math.sin(a) * radius * 0.38, 0);
        hole.rotation.x = Math.PI / 2;
        wheel.add(hole);
      }
      for (let i = 0; i < lugs; i++) {
        const a = (i / lugs) * Math.PI * 2;
        const block = box(lug * 2, radius * 0.16, width * 0.92, rubber, Math.cos(a) * (radius - lug), Math.sin(a) * (radius - lug), 0);
        block.rotation.z = a;
        wheel.add(block);
      }
      axle.add(wheel);
    }
  }

  place(body: Pose, rear: Pose, front: Pose): void {
    for (const [group, pose] of [[this.body, body], [this.rear, rear], [this.front, front]] as const) {
      group.position.set(pose.x, pose.y, 0);
      group.rotation.z = pose.angle;
    }
  }

  /** Standing in the garage, before any run. */
  park(x: number, b: Blueprint): void {
    const y = wheels[b.wheels].radius;
    const half = chassis[b.chassis].wheelbase / 2;
    this.place({ x, y, angle: 0 }, { x: x - half, y, angle: 0 }, { x: x + half, y, angle: 0 });
  }

  /** Windings glow as they near their limit, and are black once burnt. */
  showHeat(run: Run): void {
    this.windings.forEach(({ material, maxTemp }, i) => {
      const t = Math.min(1, Math.max(0, (run.temps[i]! - AIR_TEMP) / (maxTemp - AIR_TEMP)));
      material.color.setHex(run.burnt[i] ? 0x1c1a19 : palette.copper);
      material.emissive.setHex(0xff3a08);
      material.emissiveIntensity = run.burnt[i] ? 0 : t ** 2 * 1.6;
    });
  }

  fadeNearWheels(on: boolean): void {
    for (const m of this.nearWheels) {
      m.transparent = on;
      m.opacity = on ? 0.25 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }

  /** Where a motor's smoke comes from. */
  topOfMotor(i: number): THREE.Vector3 {
    return this.body.localToWorld(this.windings[i]!.top.clone());
  }

  dispose(): void {
    dispose(this.root);
  }
}
