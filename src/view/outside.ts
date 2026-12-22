import * as THREE from 'three';
import { BACK_X, bridge, hill, hillAt, SUMMIT_ROAD } from '../sim/hill';
import { box, mesh, paint, palette, tube } from './shapes';

const BOTTOM = -14;
const SIGNS = [25, 50, 75, 100];

function xAtRoad(road: number): number {
  return hill.find((p) => p.road >= road)?.x ?? hill[hill.length - 1]!.x;
}

/** A strip of the hill's surface between two depths, `lift` above it. */
function strip(near: number, far: number, lift: number): THREE.BufferGeometry {
  const points = hill.slice(1);
  const position = points.flatMap((p) => [p.x, p.ground + lift, near, p.x, p.ground + lift, far]);
  const index = points.slice(1).flatMap((_, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The cut face, between two depths below the surface. */
function layer(top: number, bottom: number, z: number): THREE.BufferGeometry {
  const points = hill.slice(1);
  const shape = new THREE.Shape([
    ...points.map((p) => new THREE.Vector2(p.x, p.ground - top)),
    ...points.map((p) => new THREE.Vector2(p.x, p.ground - bottom)).reverse(),
  ]);
  return new THREE.ShapeGeometry(shape).translate(0, 0, z);
}

/** The hill as a slice of ground, cut open on the camera's side like the garage. */
export class Outside {
  readonly root = new THREE.Group();
  private readonly flag = new THREE.Group();
  private readonly planks: THREE.Mesh[] = [];
  private fallen = 0;

  constructor() {
    const near = 2.6;
    const far = -9;
    const layers: [number, number, number][] = [
      [0, 0.35, palette.topsoil],
      [0.35, 1.5, palette.soil],
      [1.5, 2.6, palette.clay],
      [2.6, 60, palette.rock],
    ];
    for (const [top, bottom, color] of layers) {
      const cut = mesh(layer(top, bottom, near), paint(color, 0, 1));
      cut.castShadow = false;
      this.root.add(cut);
    }
    // The same soil under the garage, so the diorama is one block.
    layers.forEach(([top, bottom, color]) => {
      const from = Math.max(top, 0.3);
      const to = Math.min(bottom, -BOTTOM);
      this.root.add(box(-BACK_X + 0.2, to - from, near + 3.1, paint(color, 0, 1), BACK_X / 2 - 0.1, -(from + to) / 2, (near - 3.1) / 2));
    });

    const grass = mesh(strip(near, far, 0), paint(palette.grass, 0, 1));
    const track = mesh(strip(1.05, -1.05, 0.012), paint(palette.track, 0, 1));
    this.root.add(grass, track);

    for (const road of SIGNS) {
      const x = xAtRoad(road);
      this.addSign(`${road}m`, x, hillAt(x).y);
    }
    this.addSign(`${bridge.maxMass}kg`, bridge.from - 0.6, 0);
    this.addBridge();
    this.addTrees();
    this.addFlag();
  }

  private addSign(words: string, x: number, y: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#f7f5ea';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#1f4a38';
    c.font = '92px "Do Hyeon", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(words, 128, 70);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.root.add(tube([x, y - 0.2, -2.2], [x, y + 1.7, -2.2], 0.035, paint(palette.deepGreen)));
    this.root.add(mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshStandardMaterial({ map: texture }), x, y + 1.75, -2.15));
  }

  private addBridge(): void {
    const wood = [0xb98352, 0xa87446].map((c) => paint(c, 0, 0.9));
    const count = 12;
    const each = (bridge.to - bridge.from + 0.3) / count;
    for (let i = 0; i < count; i++) {
      const plank = box(each - 0.03, 0.08, 2.5, wood[i % 2]!);
      this.planks.push(plank);
      this.root.add(plank);
    }
    this.layBridge();
  }

  /** Puts every plank back where it belongs. */
  layBridge(): void {
    const each = (bridge.to - bridge.from + 0.3) / this.planks.length;
    this.fallen = 0;
    this.planks.forEach((plank, i) => {
      plank.position.set(bridge.from - 0.15 + (i + 0.5) * each, -0.04, 0);
      plank.rotation.set(0, 0, 0);
    });
  }

  /** Lets the planks fall into the ditch, the middle ones first. */
  dropBridge(dt: number): void {
    this.fallen += dt;
    const middle = (this.planks.length - 1) / 2;
    this.planks.forEach((plank, i) => {
      const t = Math.max(0, this.fallen - Math.abs(i - middle) * 0.03);
      const drop = Math.min(bridge.depth - 0.08, 4.9 * t * t);
      plank.position.y = -0.04 - drop;
      plank.rotation.set(((i * 7) % 5 - 2) * 0.09 * drop, ((i * 3) % 5 - 2) * 0.12 * drop, ((i * 5) % 7 - 3) * 0.16 * drop);
    });
  }

  private addTrees(): void {
    const trunk = paint(0x7a5638);
    const leaves = [0x4f8a4a, 0x679b4b, 0x3f7a4c].map((c) => paint(c, 0, 1));
    const last = hill[hill.length - 1]!.x;
    for (let i = 0; i * 3.7 + 5 < last; i++) {
      // Scattered by index, so the hill looks the same every time.
      const x = 5 + i * 3.7 + ((i * 7) % 5) * 0.4;
      const z = -3.6 - ((i * 13) % 10) * 0.5;
      const size = 0.7 + ((i * 5) % 7) * 0.12;
      const { y } = hillAt(x);
      const leaf = leaves[i % 3]!;
      this.root.add(tube([x, y - 0.3, z], [x, y + size * 1.4, z], 0.09 * size, trunk));
      this.root.add(mesh(new THREE.IcosahedronGeometry(size * 0.85, 1), leaf, x, y + size * 1.9, z));
      this.root.add(mesh(new THREE.IcosahedronGeometry(size * 0.55, 1), leaf, x + size * 0.55, y + size * 1.55, z + 0.2));
    }
  }

  private addFlag(): void {
    this.flag.add(tube([0, -0.1, 0], [0, 1.25, 0], 0.025, paint(palette.wall)));
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.25, 0, 0, 0.85, 0, 0.55, 1.05, 0], 3));
    cloth.computeVertexNormals();
    const material = paint(palette.yellow);
    material.side = THREE.DoubleSide;
    this.flag.add(mesh(cloth, material));
    this.flag.visible = false;
    this.root.add(this.flag);
  }

  /** Marks the furthest any car has got. */
  plantFlag(road: number): void {
    const x = xAtRoad(Math.min(road, SUMMIT_ROAD));
    this.flag.visible = road > 0;
    this.flag.position.set(x, hillAt(x).y, -1.35);
  }
}
