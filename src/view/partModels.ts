import * as THREE from 'three';
import type { Placed } from '../sim/blueprint';
import { sizeOf } from '../sim/layout';
import { box, mesh, paint, palette } from './shapes';

/** One loose part, standing on its own origin: x is its middle and y its underside, as in the layout. */
export interface PartModel {
  root: THREE.Group;
  /** The copper of a motor, which shows its heat. */
  winding: THREE.MeshStandardMaterial | null;
}

const DEPTH = { small: 0.3, medium: 0.4, large: 0.52 };

export function partModel(p: Pick<Placed, 'part' | 'size'>): PartModel {
  const root = new THREE.Group();
  const { w, h } = sizeOf(p);
  const part = p as Placed;

  if (part.part === 'battery') {
    const depth = DEPTH[part.size];
    const body = h - 0.04;
    root.add(box(w - 0.01, body, depth, paint(0x2f7a55, 0, 0.5), 0, body / 2, 0));
    root.add(box(w - 0.004, 0.035, depth + 0.006, paint(palette.deepGreen, 0, 0.5), 0, body - 0.05, 0));
    for (const [side, color] of [[-1, 0xd8492f], [1, palette.rubber]] as const) {
      root.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10), paint(color), side * w * 0.3, h - 0.025, depth * 0.3));
    }
    return { root, winding: null };
  }

  if (part.part === 'motor') {
    const length = { small: 0.24, medium: 0.31, large: 0.4 }[part.size];
    const r = w / 2;
    const winding = paint(palette.copper, 0.6, 0.4);
    const steel = paint(palette.steel, 0.7, 0.35);
    const turned = new THREE.Group();
    turned.add(mesh(new THREE.CylinderGeometry(r * 0.88, r * 0.88, length, 24), winding));
    // Open end plates, so the copper shows from the side.
    for (const y of [-0.5, 0.5]) {
      turned.add(mesh(new THREE.TorusGeometry(r * 0.86, r * 0.13, 8, 28).rotateX(Math.PI / 2), steel, 0, y * length, 0));
      for (let i = 0; i < 3; i++) {
        const spoke = box(r * 1.7, 0.02, r * 0.2, steel, 0, y * length * 1.03, 0);
        spoke.rotation.y = (i / 3) * Math.PI;
        turned.add(spoke);
      }
    }
    turned.add(mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, length * 1.25, 12), paint(palette.darkSteel, 0.5, 0.5)));
    turned.rotation.x = Math.PI / 2;
    turned.position.y = r;
    root.add(turned);
    return { root, winding };
  }

  const metal = paint(0xc8d0cc, 0.7, 0.3);
  root.add(box(w, 0.03, 0.26, metal, 0, 0.015, 0));
  const fins = 7;
  for (let i = 0; i < fins; i++) root.add(box(0.012, h - 0.03, 0.26, metal, (i / (fins - 1) - 0.5) * (w - 0.012), 0.03 + (h - 0.03) / 2, 0));
  return { root, winding: null };
}
