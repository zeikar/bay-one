import * as THREE from 'three';
import type { Place } from '../sim/yard';
import { bell, crate, crates, farSide, gallows, gaps, garage, groundAt, HALF_WIDTH, post, profile, ramp, shelf, trees, trunk } from '../sim/yard';
import type { Vec } from '../sim/grid';
import { box, mesh, paint, palette, tube } from './shapes';

const layers: [top: number, bottom: number, color: number][] = [
  [0, 0.35, palette.topsoil],
  [0.35, 1.5, palette.soil],
  [1.5, 2.6, palette.clay],
  [2.6, 9, palette.rock],
];

/** A strip of the ground's surface between two depths, `lift` above it. */
function strip(near: number, far: number, lift: number, from = -Infinity): THREE.BufferGeometry {
  const points = profile.filter((p) => p.x >= from);
  const position = points.flatMap((p) => [p.x, p.y + lift, near, p.x, p.y + lift, far]);
  const index = points.slice(1).flatMap((_, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const LETTERS = "88px 'Do Hyeon', sans-serif";

/** A board on a post beside the road, with a size on it. */
class Sign {
  readonly root = new THREE.Group();
  private readonly picture = document.createElement('canvas');
  private readonly face = new THREE.CanvasTexture(this.picture);
  private words = '';
  private done = false;

  constructor([x, y, z]: Vec) {
    [this.picture.width, this.picture.height] = [256, 128];
    this.face.colorSpace = THREE.SRGBColorSpace;
    const green = paint(palette.deepGreen);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ map: this.face }));
    board.rotation.y = -Math.PI / 2;
    board.position.set(x - 0.05, y, z);
    // The lettering may come after the first drawing.
    void document.fonts.load(LETTERS).then(() => this.draw());
    this.root.add(board, box(0.04, 0.6, 1.15, green, x - 0.02, y, z));
  }

  show(words: string, done: boolean): void {
    [this.words, this.done] = [words, done];
    this.draw();
  }

  private draw(): void {
    const c = this.picture.getContext('2d')!;
    c.fillStyle = this.done ? '#f6bd16' : '#f3ead2';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#17382a';
    c.font = LETTERS;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(this.words, 128, 70);
    this.face.needsUpdate = true;
  }
}

/** The yard as a slab of ground with its layers showing at the edges. */
export class Outside {
  readonly root = new THREE.Group();
  readonly crates: THREE.Group[] = [];
  private readonly far = box(1, 1, 1, paint(0xb98352, 0, 0.9));
  private readonly sign = new Sign([post.at[0], 1.7, post.at[2]]);
  private readonly bellSign = new Sign([bell.x - 0.05, 1.5, bell.post]);
  readonly bell = new THREE.Group();
  /** The post and the boom, each stretched to its size. */
  private readonly gallows = [0, 1].map(() => box(1, 1, 1, paint(palette.deepGreen)));

  constructor() {
    for (const [top, bottom, color] of layers) {
      const shape = new THREE.Shape([
        ...profile.map((p) => new THREE.Vector2(p.x, p.y - top - 0.01)),
        ...profile.map((p) => new THREE.Vector2(p.x, p.y - bottom)).reverse(),
      ]);
      const slab = mesh(new THREE.ExtrudeGeometry(shape, { depth: HALF_WIDTH * 2, bevelEnabled: false }).translate(0, 0, -HALF_WIDTH), paint(color, 0, 1));
      slab.castShadow = false;
      this.root.add(slab);
    }
    this.root.add(mesh(strip(HALF_WIDTH, -HALF_WIDTH, 0), paint(palette.grass, 0, 1)));
    this.root.add(mesh(strip(1.4, -1.4, 0.012, 0), paint(palette.track, 0, 1)));
    // The bay's own floor reaches a little past its open side.
    this.root.add(box(-garage.back + 0.6, 0.02, HALF_WIDTH - garage.left - 3.6, paint(palette.concrete), garage.back / 2 + 0.3, 0.004, (HALF_WIDTH + garage.left - 3.6) / 2));
    this.addRamp();
    this.root.add(this.far, this.sign.root, box(...post.size, paint(palette.deepGreen), ...post.at));
    this.root.add(this.bell, this.bellSign.root, ...this.gallows);
    this.addBell();
    this.hangBell(null);
    this.setSize('gap', gaps[0]!, false);
    for (const { size, at } of shelf) this.root.add(box(...size, paint(0xb98352, 0, 0.9), ...at));
    this.addCrates();
    this.addTrees();
  }

  setSize(place: Place, size: number, done: boolean): void {
    (place === 'gap' ? this.sign : this.bellSign).show(`${size.toFixed(1)} m`, done);
    if (place === 'bell') return;
    const far = farSide(size);
    this.far.scale.set(...far.size);
    this.far.position.set(...far.at);
  }

  /** Hangs the bell with its rim this high, or puts it all away. */
  hangBell(rim: number | null): void {
    for (const o of [this.bell, this.bellSign.root, ...this.gallows]) o.visible = rim !== null;
    if (rim === null) return;
    gallows(rim).forEach(({ size, at }, i) => {
      this.gallows[i]!.scale.set(...size);
      this.gallows[i]!.position.set(...at);
    });
    this.bell.position.set(bell.x, rim + bell.height + bell.link, bell.z);
  }

  private addBell(): void {
    const { radius, crown, height, link } = bell;
    const brass = paint(palette.yellow, 0.55, 0.35);
    brass.side = THREE.DoubleSide;
    const outline = [[0, 0], [crown * 0.8, 0], [crown, 0.05], [crown * 1.08, 0.2], [crown * 1.25, height * 0.68], [radius * 0.92, height * 0.9], [radius, height]].map(([r, down]) => new THREE.Vector2(r, -link - down!));
    this.bell.add(mesh(new THREE.LatheGeometry(outline, 32), brass));
    const iron = paint(palette.darkSteel, 0.5, 0.5);
    this.bell.add(tube([0, 0, 0], [0, -link, 0], 0.025, iron));
    this.bell.add(tube([0, -link, 0], [0, -link - height + 0.02, 0], 0.015, iron), mesh(new THREE.SphereGeometry(0.06, 16, 12), iron, 0, -link - height + 0.02, 0));
  }

  private addRamp(): void {
    const { x, z, length, height, width } = ramp;
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(length, 0), new THREE.Vector2(length, height)]);
    this.root.add(mesh(new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(x, 0, z - width / 2), paint(0xb98352, 0, 0.9)));
  }

  private addCrates(): void {
    const wood = [0xb98352, 0xa87446].map((c) => paint(c, 0, 0.9));
    const s = crate.size;
    for (const _ of crates) {
      const g = new THREE.Group();
      g.add(box(s - 0.03, s - 0.03, s - 0.03, wood[1]!));
      for (const y of [-1, 1]) {
        g.add(box(s, 0.07, s, wood[0]!, 0, (y * (s - 0.07)) / 2, 0));
        for (const x of [-1, 1]) for (const z of [-1, 1]) if (y > 0) g.add(box(0.07, s - 0.02, 0.07, wood[0]!, (x * (s - 0.07)) / 2, 0, (z * (s - 0.07)) / 2));
      }
      this.crates.push(g);
      this.root.add(g);
    }
    this.reset();
  }

  /** Puts everything back that a machine moved. */
  reset(): void {
    this.bell.quaternion.identity();
    this.crates.forEach((g, i) => {
      g.position.set(...crates[i]!);
      g.quaternion.identity();
    });
  }

  private addTrees(): void {
    const bark = paint(0x7a5638);
    const leaves = [0x4f8a4a, 0x679b4b, 0x3f7a4c].map((c) => paint(c, 0, 1));
    trees.forEach(({ x, z, size }, i) => {
      const y = groundAt(x);
      const leaf = leaves[i % 3]!;
      this.root.add(tube([x, y - trunk.depth, z], [x, y + size * trunk.height, z], trunk.radius * size, bark));
      this.root.add(mesh(new THREE.IcosahedronGeometry(size * 0.85, 1), leaf, x, y + size * 1.9, z));
      this.root.add(mesh(new THREE.IcosahedronGeometry(size * 0.55, 1), leaf, x + size * 0.55, y + size * 1.55, z + 0.2));
    });
  }
}
