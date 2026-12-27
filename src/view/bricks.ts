import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { add, directions, key } from '../sim/grid';
import type { Placed } from '../sim/blueprint';
import type { Gear, Kind, Part } from '../sim/parts';
import { CELL, eye, parts, piston, WHEEL_RADIUS } from '../sim/parts';
import { mesh, paint, palette } from './shapes';

/** One part as drawn, around its own [0, 0, 0]. */
export interface Brick {
  root: THREE.Group;
  /** A motor's copper, or a piston's, which shows its heat. */
  copper: THREE.MeshStandardMaterial | null;
  shaft: THREE.Object3D | null;
  /** A lever's stick. */
  stick: THREE.Object3D | null;
  /** Puts a piston's head so many metres out. */
  extend: ((metres: number) => void) | null;
  /** Shows an eye look so many metres ahead, and whether it lets power through. At 0 there is nothing to be seen of that. */
  look: ((metres: number, lets: boolean) => void) | null;
}

const HALF = CELL / 2;
const up = new THREE.Vector3(0, 1, 0);

// Shared by every part and kept for good.
const paints = {
  frame: paint(palette.yellow, 0.1, 0.45),
  hole: paint(0x3b2f12, 0.2, 0.8),
  dark: paint(0x20211f, 0.2, 0.8),
  steel: paint(0xb9bfbb, 0.65, 0.35),
  casing: paint(0x8f9894, 0.4, 0.5),
  green: paint(0x2f7a55, 0, 0.5),
  rubber: paint(palette.rubber, 0, 0.95),
  knob: paint(0xc9321f, 0, 0.35),
  arrows: paint(0xffffff, 0, 0.7),
  white: paint(0xf4f3ec, 0, 0.25),
  iris: paint(0x2c6f86, 0.1, 0.3),
  lit: new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff4a10, emissiveIntensity: 1.6 }),
};
const beams = [0x2c6f86, 0xff4a10].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));

const tile = (inset = 0.003): THREE.BufferGeometry => new RoundedBoxGeometry(CELL - inset, CELL - inset, CELL - inset, 2, 0.014);

/** One rounded cube per cell, with a bolt hole in every outside face but one that moves out or holds nothing. */
function cubes({ cells, face }: Part): { body: THREE.BufferGeometry; holes: THREE.BufferGeometry } {
  const taken = new Set(cells.map(key));
  const body: THREE.BufferGeometry[] = [];
  const holes: THREE.BufferGeometry[] = [];
  for (const cell of cells) {
    const [x, y, z] = cell.map((n) => n * CELL) as [number, number, number];
    body.push(tile().translate(x, y, z));
    for (const out of directions) {
      if (taken.has(key(add(cell, out))) || ['pushing', 'blank'].includes(face(cell, out))) continue;
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...out));
      holes.push(new THREE.CircleGeometry(0.042, 20).applyQuaternion(turn).translate(x + out[0] * HALF, y + out[1] * HALF, z + out[2] * HALF).toNonIndexed());
    }
  }
  return { body: mergeGeometries(body), holes: mergeGeometries(holes) };
}

function tyre(): THREE.BufferGeometry {
  const width = CELL * 0.86;
  const lugs = 18;
  const pieces: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(WHEEL_RADIUS - 0.022, WHEEL_RADIUS - 0.022, width * 0.94, 36).toNonIndexed()];
  for (let i = 0; i < lugs; i++) {
    for (const side of [-1, 1]) {
      const a = ((i + (side > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2;
      pieces.push(new THREE.BoxGeometry(0.04, width * 0.5, 0.055).toNonIndexed().translate(WHEEL_RADIUS - 0.022, side * width * 0.25, 0).rotateY(a));
    }
  }
  return mergeGeometries(pieces);
}

function rim(): { body: THREE.BufferGeometry; holes: THREE.BufferGeometry } {
  const width = CELL * 0.9;
  const holes = [new THREE.CylinderGeometry(0.036, 0.036, width + 0.006, 16).toNonIndexed()];
  // Bolts, so that a turning wheel can be seen to turn.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    holes.push(new THREE.CylinderGeometry(0.016, 0.016, width + 0.006, 10).toNonIndexed().translate(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1));
  }
  return { body: new THREE.CylinderGeometry(WHEEL_RADIUS * 0.55, WHEEL_RADIUS * 0.55, width, 28), holes: mergeGeometries(holes) };
}

const made = new Map<string, THREE.BufferGeometry>();
function once(name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = made.get(name);
  if (!g) made.set(name, (g = make()));
  return g;
}

/** The steel face something turns on, and its shaft. */
function spindle(): THREE.Object3D {
  const shaft = new THREE.Group();
  shaft.add(mesh(once('shaft', () => new THREE.CylinderGeometry(0.032, 0.032, 0.09, 16)), paints.steel, 0, HALF + 0.005, 0));
  // Flat on one side, so it can be seen to turn.
  shaft.add(mesh(once('key', () => new THREE.BoxGeometry(0.075, 0.03, 0.018)), paints.dark, 0, HALF + 0.03, 0));
  return shaft;
}

/** How many arrows a motor wears: the faster its gear, the more. The one that holds has a bar in front of its arrow. */
const ARROWS: Record<Gear, number> = { fast: 3, middle: 2, strong: 1, holding: 1 };

/** Arrows round the sides of a motor or a piston, the way it goes when its lever is pushed forwards. */
function arrows(kind: Kind, gear: Gear, reversed: boolean): THREE.BufferGeometry {
  const [tall, thick, step] = [0.068, 0.034, 0.054];
  const shape = (points: [number, number][]): THREE.BufferGeometry => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  const count = ARROWS[gear];
  const flat = Array.from({ length: count }, (_, i) => {
    const x = (i - (count - 1) / 2) * step - tall / 4 - thick / 2;
    return shape([[x, -tall], [x + thick, -tall], [x + thick + tall / 2, 0], [x + thick, tall], [x, tall], [x + tall / 2, 0]]);
  });
  if (gear === 'holding') flat.push(shape([[0.048, -tall], [0.048 + thick, -tall], [0.048 + thick, tall], [0.048, tall]]));
  const side = mergeGeometries(flat);
  // Turned over, they point the other way.
  if (reversed) side.rotateZ(Math.PI);
  if (kind === 'piston') side.rotateZ(Math.PI / 2).translate(0, HALF + 0.024, 0);
  // Below the steel plate, and over the bolt hole, or a single one would be lost behind it.
  side.translate(0, -0.024, HALF + 0.0008);
  return mergeGeometries([0, 1, 2, 3].map((i) => side.clone().rotateY((i * Math.PI) / 2)));
}

export function brick({ kind, gear = 'middle', reversed = false }: Pick<Placed, 'kind' | 'gear' | 'reversed'>): Brick {
  const root = new THREE.Group();
  const none = { root, copper: null, shaft: null, stick: null, extend: null, look: null };
  const body = once(`${kind} body`, () => (kind === 'wheel' ? rim().body : cubes(parts[kind]).body));
  const holes = once(`${kind} holes`, () => (kind === 'wheel' ? rim().holes : cubes(parts[kind]).holes));
  switch (kind) {
    case 'block':
    case 'beam':
    case 'plate':
      root.add(mesh(body, paints.frame), mesh(holes, paints.hole));
      return none;
    case 'wheel':
      root.add(mesh(once('tyre', tyre), paints.rubber), mesh(body, paints.frame), mesh(holes, paints.dark));
      return none;
    case 'battery':
      root.add(mesh(body, paints.green), mesh(holes, paints.dark));
      for (const [x, metal] of [[0, paints.knob], [1, paints.dark]] as const) {
        root.add(mesh(once('terminal', () => new THREE.CylinderGeometry(0.026, 0.03, 0.03, 14)), metal, x * CELL + (x ? 0.05 : -0.05), HALF, -0.06));
      }
      return none;
    case 'axle': {
      const shaft = spindle();
      root.add(mesh(body, paints.casing), mesh(holes, paints.dark), shaft);
      return { ...none, shaft };
    }
    case 'motor': {
      const shaft = spindle();
      const copper = paint(palette.copper, 0.5, 0.42);
      root.add(mesh(body, copper), mesh(holes, paints.dark), shaft);
      root.add(mesh(once(`arrows ${gear} ${reversed}`, () => arrows(kind, gear, reversed)), paints.arrows));
      root.add(mesh(once('faceplate', () => new RoundedBoxGeometry(CELL - 0.012, 0.05, CELL - 0.012, 2, 0.01)), paints.steel, 0, HALF - 0.023, 0));
      return { ...none, copper, shaft };
    }
    case 'piston': {
      const copper = paint(palette.copper, 0.5, 0.42);
      const top = 1.5 * CELL;
      const { stroke, thick } = piston;
      root.add(mesh(once('cylinder', () => new RoundedBoxGeometry(CELL - 0.003, 2 * CELL - thick - 0.006, CELL - 0.003, 2, 0.014)), copper, 0, HALF - thick / 2, 0));
      root.add(mesh(holes, paints.dark), mesh(once(`push ${reversed}`, () => arrows(kind, gear, reversed)), paints.arrows));
      // A rod as long as its way out would not fit inside, so it comes out in two.
      const long = 0.3;
      const [sleeve, head] = [new THREE.Group(), new THREE.Group()];
      sleeve.add(mesh(once('sleeve', () => new THREE.CylinderGeometry(0.052, 0.052, long, 20)), paints.casing, 0, top - thick - long / 2 - 0.004, 0));
      head.add(mesh(once('rod', () => new THREE.CylinderGeometry(0.035, 0.035, long, 18)), paints.steel, 0, top - thick - long / 2, 0));
      head.add(mesh(once('head', () => new RoundedBoxGeometry(CELL - 0.012, thick - 0.002, CELL - 0.012, 2, 0.01)), paints.steel, 0, top - thick / 2, 0));
      root.add(sleeve, head);
      const extend = (metres: number): void => {
        head.position.y = metres;
        sleeve.position.y = Math.min(metres, stroke) / 2;
      };
      return { ...none, copper, extend };
    }
    case 'lever': {
      const stick = new THREE.Group();
      stick.position.y = HALF - 0.02;
      stick.add(mesh(once('stick', () => new THREE.CylinderGeometry(0.012, 0.012, 0.14, 10)), paints.steel, 0, 0.07, 0));
      stick.add(mesh(once('knob', () => new THREE.SphereGeometry(0.038, 18, 14)), paints.knob, 0, 0.15, 0));
      root.add(mesh(body, paints.casing), mesh(holes, paints.dark), stick);
      return { ...none, stick };
    }
    case 'eye': {
      const iris = mesh(once('iris', () => new THREE.SphereGeometry(0.0785, 24, 8, 0, Math.PI * 2, 0, 0.62)), paints.iris, 0, HALF - 0.016, 0);
      root.add(mesh(body, paints.casing), mesh(holes, paints.dark), iris);
      root.add(mesh(once('eyeball', () => new THREE.SphereGeometry(0.076, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2)), paints.white, 0, HALF - 0.016, 0));
      root.add(mesh(once('pupil', () => new THREE.SphereGeometry(0.081, 20, 6, 0, Math.PI * 2, 0, 0.29)), paints.dark, 0, HALF - 0.016, 0));
      // As long as it is tall, so that stretching it makes it that many metres.
      const beam = mesh(once('beam', () => new THREE.CylinderGeometry(0.006, 0.006, 1, 8, 1, true).translate(0, 0.5, 0)), beams[0]!, 0, HALF, 0);
      beam.castShadow = beam.receiveShadow = false;
      // Nobody means to click on that.
      beam.raycast = () => {};
      root.add(beam);
      const look = (metres: number, lets: boolean): void => {
        beam.visible = metres > 0;
        beam.scale.y = Math.max(1e-3, metres);
        beam.material = beams[lets ? 1 : 0]!;
        iris.material = lets ? paints.lit : paints.iris;
      };
      look(0, false);
      return { ...none, look };
    }
  }
}

/** A see-through copy to show where a part would go. */
export function ghost(p: Placed): THREE.Group {
  const { root, look } = brick(p);
  look?.(eye.near[p.near ?? 0]!, false);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = (o.material as THREE.Material).clone();
    m.transparent = true;
    m.opacity = 0.62;
    if (m instanceof THREE.MeshStandardMaterial) {
      m.emissive.setHex(0xffffff);
      m.emissiveIntensity = 0.16;
    }
    o.material = m;
    o.castShadow = false;
  });
  return root;
}

const cableMaterial = paint(0x1b1c1b, 0.1, 0.7);
const plug = new THREE.CylinderGeometry(0.026, 0.03, 0.05, 12);

/** A cable between two sockets, hanging a little. */
export class Cable {
  readonly root = new THREE.Group();
  private readonly line = mesh(new THREE.BufferGeometry(), cableMaterial);
  private readonly ends = [mesh(plug, cableMaterial), mesh(plug, cableMaterial)] as const;

  constructor() {
    this.root.add(this.line, ...this.ends);
  }

  /** Each end is where it plugs in and the way that socket faces. */
  lay(a: THREE.Vector3, aOut: THREE.Vector3, b: THREE.Vector3, bOut: THREE.Vector3): void {
    const reach = 0.1 + a.distanceTo(b) * 0.35;
    const from = a.clone().addScaledVector(aOut, reach);
    const to = b.clone().addScaledVector(bOut, reach);
    from.y -= 0.04;
    to.y -= 0.04;
    this.line.geometry.dispose();
    this.line.geometry = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(a, from, to, b), 18, 0.015, 7);
    this.ends[0].position.copy(a);
    this.ends[1].position.copy(b);
    this.ends[0].quaternion.setFromUnitVectors(up, aOut);
    this.ends[1].quaternion.setFromUnitVectors(up, bOut);
  }

  dispose(): void {
    this.line.geometry.dispose();
  }
}

/** Takes pictures on nothing, with the page's own renderer: a browser has only so many. */
export class Studio {
  private readonly canvas = document.createElement('canvas');
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const sun = new THREE.DirectionalLight(0xfff4de, 3.2);
    sun.position.set(2, 4, 3);
    this.scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9fae9f, 2.1));
  }

  /** From this way, `half` metres each way from its middle. */
  private shoot(root: THREE.Object3D, from: THREE.Vector3, half: { x: number; y: number }, width: number, height: number): string {
    const { renderer, canvas, scene, camera } = this;
    const before = { size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio() };
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0, 0);
    Object.assign(camera, { left: -half.x, right: half.x, top: half.y, bottom: -half.y });
    camera.updateProjectionMatrix();
    camera.position.copy(from);
    camera.lookAt(0, 0, 0);
    scene.add(root);
    renderer.render(scene, camera);
    Object.assign(canvas, { width, height });
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    scene.remove(root);
    renderer.setPixelRatio(before.ratio);
    renderer.setSize(before.size.x, before.size.y, false);
    return canvas.toDataURL();
  }

  part(root: THREE.Object3D, half: number): string {
    root.position.sub(new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3()));
    return this.shoot(root, new THREE.Vector3(1.6, 1.5, 2.6), { x: half, y: half }, 176, 176);
  }

  /** As large as fits. */
  take(root: THREE.Object3D): string {
    const [width, height] = [256, 192];
    const from = new THREE.Vector3(1.9, 2.55, 2.45).setLength(20);
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, new THREE.Vector3(), up));
    const flat = new THREE.Box3();
    root.updateMatrixWorld(true);
    // Part by part, as one box round all of it would leave wide margins.
    for (const o of root.children) {
      const { min, max } = new THREE.Box3().setFromObject(o);
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) flat.expandByPoint(new THREE.Vector3(x, y, z).applyQuaternion(turn.clone().invert()));
    }
    const size = flat.getSize(new THREE.Vector3());
    root.position.sub(flat.getCenter(new THREE.Vector3()).applyQuaternion(turn));
    const y = 0.52 * Math.max(size.y, (size.x * height) / width);
    return this.shoot(root, from, { x: (y * width) / height, y }, width, height);
  }
}

/** A picture of each part for the shelf. */
export function portraits(studio: Studio, all: readonly Kind[]): Record<Kind, string> {
  const taken = all.map((kind): [Kind, string] => {
    const { root, copper, extend } = brick({ kind });
    extend?.(0.14);
    if (kind === 'eye') root.rotation.set(1.1, 0, -0.45);
    // Standing the way it would on a machine.
    if (kind === 'wheel' || kind === 'motor' || kind === 'axle') root.rotation.set(Math.PI / 2, 0, kind === 'wheel' ? 0 : -0.9);
    const picture = studio.part(root, { block: 0.17, axle: 0.17, motor: 0.17, eye: 0.17, lever: 0.21, battery: 0.21, piston: 0.29, wheel: 0.33, beam: 0.46, plate: 0.5 }[kind]);
    copper?.dispose();
    return [kind, picture];
  });
  return Object.fromEntries(taken) as Record<Kind, string>;
}
