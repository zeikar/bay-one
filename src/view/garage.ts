import * as THREE from 'three';
import type { Box } from '../sim/yard';
import { bench, garage } from '../sim/yard';
import { box, mesh, paint, palette, tube } from './shapes';

const HEIGHT = 4.6;
const { back: BACK_X, left: BACK_Z, right: FRONT_Z } = garage;
const DOOR_HEIGHT = 2.9;
const SLATS = 14;

/** The garage as a cutaway: it has no front wall, and whatever else stands between the camera and the bay is hidden. */
export class Garage {
  readonly root = new THREE.Group();
  private readonly slats: THREE.Mesh[] = [];
  private readonly behind = new THREE.Group();
  private readonly side = new THREE.Group();
  private readonly door = new THREE.Group();
  private readonly roof = new THREE.Group();
  private readonly lamp = new THREE.Group();
  private readonly post = new THREE.Group();
  private readonly sheet = new THREE.Group();

  constructor() {
    const { root, behind, side, door, roof } = this;
    root.add(behind, side, door, roof, this.lamp, this.sheet);
    door.add(this.post);
    const depth = FRONT_Z - BACK_Z;
    const midZ = (FRONT_Z + BACK_Z) / 2;
    const wall = paint(palette.wall);
    const green = paint(palette.green);
    const beam = paint(palette.deepGreen);
    const width = -BACK_X;

    root.add(box(width, 0.3, depth, paint(palette.concrete), BACK_X / 2, -0.15, midZ));
    behind.add(box(width, 3.05, 0.2, wall, BACK_X / 2, 1.55 + 3.05 / 2, BACK_Z));
    behind.add(box(width, 1.55, 0.24, green, BACK_X / 2, 1.55 / 2, BACK_Z));
    side.add(box(0.2, 1.55, depth, green, BACK_X - 0.12, 1.55 / 2, midZ));
    side.add(box(0.18, 3.05, depth, wall, BACK_X - 0.12, 1.55 + 3.05 / 2, midZ));
    // Above the door, and the post behind it. The one in front would hide the car on its way out.
    door.add(box(0.24, HEIGHT - DOOR_HEIGHT, depth, wall, 0, (HEIGHT + DOOR_HEIGHT) / 2, midZ));
    this.post.add(box(0.26, DOOR_HEIGHT, 1.1, green, 0, DOOR_HEIGHT / 2, BACK_Z + 0.55));
    roof.add(box(width + 0.5, 0.18, depth + 0.3, beam, BACK_X / 2 - 0.05, HEIGHT + 0.09, midZ));
    for (const x of [-1.8, -4.4]) roof.add(box(0.14, 0.2, depth, beam, x, HEIGHT - 0.12, midZ));

    const slat = paint(palette.steel, 0.4, 0.5);
    for (let i = 0; i < SLATS; i++) {
      const s = box(0.06, DOOR_HEIGHT / SLATS - 0.015, FRONT_Z - 0.4 - (BACK_Z + 1.1), slat, 0, 0, (FRONT_Z - 0.4 + BACK_Z + 1.1) / 2);
      this.slats.push(s);
      door.add(s);
    }
    door.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, FRONT_Z - 0.4 - (BACK_Z + 1.1), 20).rotateX(Math.PI / 2), beam, -0.3, DOOR_HEIGHT + 0.22, (FRONT_Z + BACK_Z + 0.7) / 2));
    this.openDoor(0);

    this.addBench();
    this.addSheet();
    this.addLamp(-3);
  }

  /** Hides what the camera would otherwise be looking at the back of, or through at a machine that went out. `high` is for a look at something above the door. */
  showFrom(camera: THREE.Vector3, target: THREE.Vector3, high: boolean): void {
    this.behind.visible = camera.z > BACK_Z;
    this.side.visible = camera.x > BACK_X - 0.2;
    this.roof.visible = camera.y < HEIGHT - 0.2 && !high;
    // It hangs right over the machine.
    this.lamp.visible = camera.y < 3 && !high;
    // From in its corner or beyond, the sheet fills the picture.
    this.sheet.visible = this.behind.visible && (camera.z > BACK_Z + 2.1 || camera.x > BACK_X + 2.8);
    this.post.visible = target.x < 0 || camera.z > BACK_Z + 1.1;
    // Up by the roll of the door it is in the way both of a machine outside and of one still in the bay.
    const overDoor = camera.y > DOOR_HEIGHT - 0.3 && (target.x > -1 ? camera.x < target.x : camera.x > target.x);
    // From the road side it would hide a machine that is still in the bay.
    const fromRoad = target.x > 0 && (camera.z > FRONT_Z || camera.y > HEIGHT);
    this.door.visible = (camera.x < 0.2 || fromRoad) && !overDoor && !high;
  }

  /** 0 is shut, 1 is open: the slats go up and vanish into the roll. */
  openDoor(open: number): void {
    const each = DOOR_HEIGHT / SLATS;
    this.slats.forEach((slat, i) => {
      slat.position.y = (i + 0.5) * each + open * DOOR_HEIGHT;
      slat.visible = slat.position.y < DOOR_HEIGHT;
    });
  }

  private addBench(): void {
    const wood = paint(0xb98352);
    const cabinet = paint(palette.deepGreen);
    const z = BACK_Z + 0.5;
    const solid = ({ size, at }: Box, material: THREE.Material): void => void this.behind.add(box(...size, material, ...at));
    solid(bench.top, wood);
    solid(bench.cabinet, cabinet);
    solid(bench.leg, cabinet);
    for (const y of [0.2, 0.46, 0.72]) this.behind.add(box(0.26, 0.03, 0.03, paint(palette.steel, 0.6, 0.4), -0.95, y, z + 0.32));
    // Vice.
    this.behind.add(box(0.2, 0.14, 0.16, paint(palette.darkSteel, 0.5, 0.5), -2.1, 1.03, z + 0.1));
    this.behind.add(box(0.05, 0.12, 0.18, paint(palette.steel, 0.6, 0.4), -1.95, 1.14, z + 0.1));

    // Tools over their painted outlines.
    const board = box(1.9, 0.95, 0.04, paint(palette.green), -1.55, 1.95, BACK_Z + 0.13);
    this.behind.add(board);
    const steel = paint(palette.steel, 0.6, 0.35);
    const handle = paint(palette.yellow);
    for (let i = 0; i < 4; i++) {
      const x = -2.3 + i * 0.17;
      const l = 0.5 - i * 0.07;
      this.behind.add(tube([x, 2.25, -2.82], [x, 2.25 - l, -2.82], 0.018, steel));
      this.behind.add(mesh(new THREE.TorusGeometry(0.04, 0.015, 8, 16), steel, x, 2.27, -2.82));
    }
    for (let i = 0; i < 3; i++) {
      const x = -1.45 + i * 0.16;
      this.behind.add(tube([x, 2.26, -2.82], [x, 2.05, -2.82], 0.03, handle));
      this.behind.add(tube([x, 2.05, -2.82], [x, 1.8, -2.82], 0.01, steel));
    }
    this.behind.add(tube([-0.85, 2.2, -2.82], [-0.85, 1.72, -2.82], 0.022, handle));
    this.behind.add(box(0.24, 0.09, 0.08, paint(palette.darkSteel, 0.5, 0.5), -0.85, 2.22, -2.82));
  }

  /** Something large under a sheet. VISION.md says what it is for, not what it is. */
  private addSheet(): void {
    const profile = [
      [0.02, 4.0], [0.3, 3.96], [0.42, 3.75], [0.44, 3.45], [0.62, 3.25], [1.02, 3.08], [1.12, 2.8],
      [1.08, 2.2], [1.05, 1.5], [1.12, 0.8], [1.3, 0.02],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const sheet = new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(48), 96);
    const p = sheet.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      // Folds hang from the shoulders and deepen towards the floor.
      const fold = 1 + (Math.sin(a * 11) * 0.5 + Math.sin(a * 17 + 1) * 0.5) * 0.09 * Math.max(0, 1 - y / 3.1);
      p.setXYZ(i, x * fold, y, z * fold * 0.72);
    }
    sheet.computeVertexNormals();
    const material = paint(palette.sheet, 0, 1);
    material.side = THREE.DoubleSide;
    this.sheet.add(mesh(sheet, material, BACK_X + 1.45, 0, BACK_Z + 1.1));
  }

  private addLamp(x: number): void {
    const z = -0.4;
    this.lamp.add(tube([x, HEIGHT, z], [x, 3.75, z], 0.012, paint(palette.rubber)));
    const shade = paint(palette.deepGreen);
    shade.side = THREE.DoubleSide;
    this.lamp.add(mesh(new THREE.CylinderGeometry(0.07, 0.4, 0.26, 28, 1, true), shade, x, 3.65, z));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff3cf }));
    bulb.position.set(x, 3.56, z);
    this.lamp.add(bulb);
    const light = new THREE.PointLight(0xffe2ad, 26, 9, 1.7);
    light.position.set(x, 3.4, z + 0.3);
    this.root.add(light);
  }
}
