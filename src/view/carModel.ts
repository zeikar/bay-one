import * as THREE from 'three';
import type { Blueprint } from '../sim/blueprint';
import { AIR_TEMP } from '../sim/car';
import { chassis, motors, mounts, wheels } from '../sim/parts';
import type { Pose } from '../sim/run';
import { box, dispose, mesh, paint, palette, tube } from './shapes';

const batterySize = { small: [0.26, 0.2, 0.3], medium: [0.36, 0.25, 0.4], large: [0.5, 0.32, 0.52] } as const;
const motorSize = { small: [0.1, 0.24], medium: [0.13, 0.31], large: [0.17, 0.4] } as const;
const TRACK = 0.6;

/** The car as drawn. Its parts sit where the simulation puts their weight. */
export class CarModel {
  readonly root = new THREE.Group();
  /** Where smoke comes from, in the body's space. */
  readonly motorSpot = new THREE.Vector3();
  private readonly body = new THREE.Group();
  private readonly rear = new THREE.Group();
  private readonly front = new THREE.Group();
  private readonly winding = paint(palette.copper, 0.6, 0.4);
  private readonly maxTemp: number;

  constructor(b: Blueprint) {
    this.maxTemp = motors[b.motor].maxTemp;
    this.root.add(this.body, this.rear, this.front);
    this.addFrame(chassis[b.chassis].wheelbase / 2);
    this.addLoads(b);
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
    const seat = paint(palette.deepGreen);
    this.body.add(box(0.3, 0.06, 0.3, seat, 0.08, 0.36, -0.05));
    const back = box(0.06, 0.4, 0.3, seat, -0.1, 0.55, -0.05);
    back.rotation.z = 0.18;
    this.body.add(back);
    for (const x of [-half, half]) this.body.add(tube([x, 0, -TRACK], [x, 0, TRACK], 0.028, paint(palette.steel, 0.7, 0.35)));
  }

  private addLoads(b: Blueprint): void {
    const half = chassis[b.chassis].wheelbase / 2;
    const [bw, bh, bd] = batterySize[b.battery];
    const batteryX = mounts[b.mount] * half;
    const casing = paint(0x2f7a55, 0, 0.5);
    this.body.add(box(bw, bh, bd, casing, batteryX, 0.045 + bh / 2, 0.08));
    for (const [dx, color] of [[-0.3, 0xd8492f], [0.3, palette.rubber]] as const) {
      this.body.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10), paint(color), batteryX + dx * bw, 0.07 + bh, 0.2));
    }

    const [r, length] = motorSize[b.motor];
    const motorX = -0.55 * half;
    const motorY = 0.06 + r;
    const motor = new THREE.Group();
    motor.add(mesh(new THREE.CylinderGeometry(r, r, length, 24), this.winding));
    for (const y of [-0.5, 0.5]) motor.add(mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.12, length * 0.2, 24), paint(palette.steel, 0.7, 0.35), 0, y * length, 0));
    motor.rotation.x = Math.PI / 2;
    motor.position.set(motorX, motorY, 0.14);
    this.body.add(motor);
    this.motorSpot.set(motorX, motorY + r, 0.14);

    // A stronger gear is a bigger one.
    const big = 0.07 + b.gear * 0.006;
    const gears = paint(palette.steel, 0.6, 0.4);
    for (const [x, radius] of [[motorX, 0.07], [-half, big]] as const) {
      const wheel = mesh(new THREE.CylinderGeometry(radius, radius, 0.06, 18), gears, x, x === motorX ? motorY : 0, -0.1);
      wheel.rotation.x = Math.PI / 2;
      this.body.add(wheel);
    }

    if (b.heatsink !== 'none') {
      const tall = b.heatsink === 'tower' ? 0.3 : 0.13;
      const fins = paint(0xc8d0cc, 0.7, 0.3);
      for (let i = -3; i <= 3; i++) this.body.add(box(0.012, tall, length * 0.9, fins, motorX + i * 0.032, motorY + r + tall / 2, 0.14));
    }
  }

  private addWheels(axle: THREE.Group, type: Blueprint['wheels']): void {
    const { radius } = wheels[type];
    const width = { road: 0.13, trail: 0.19, mud: 0.27 }[type];
    const lugs = { road: 0, trail: 16, mud: 14 }[type];
    const lug = { road: 0, trail: 0.02, mud: 0.045 }[type];
    const rubber = paint(palette.rubber, 0, 0.95);
    const rim = paint(palette.yellow, 0.1, 0.45);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.z = side * TRACK;
      const tyre = mesh(new THREE.CylinderGeometry(radius - lug, radius - lug, width, 32), rubber);
      const disc = mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.012, 24), rim);
      const hub = mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 12), paint(palette.darkSteel, 0.5, 0.5));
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

  /** The winding glows as it nears its limit, and is black once burnt. */
  showHeat(temp: number, burnt: boolean): void {
    const t = Math.min(1, Math.max(0, (temp - AIR_TEMP) / (this.maxTemp - AIR_TEMP)));
    this.winding.color.setHex(burnt ? 0x1c1a19 : palette.copper);
    this.winding.emissive.setHex(0xff3a08);
    this.winding.emissiveIntensity = burnt ? 0 : t ** 2 * 1.6;
  }

  motorPosition(): THREE.Vector3 {
    return this.body.localToWorld(this.motorSpot.clone());
  }

  dispose(): void {
    dispose(this.root);
  }
}
