import * as THREE from 'three';

export const palette = {
  green: 0x7fa389,
  deepGreen: 0x1f4a38,
  wall: 0xe9ebe0,
  concrete: 0x9f9d95,
  yellow: 0xf6bd16,
  rubber: 0x2b2d2c,
  steel: 0x9aa09d,
  darkSteel: 0x565c59,
  copper: 0xc9713a,
  grass: 0x7fae4e,
  topsoil: 0x6b4a33,
  soil: 0x8f684a,
  clay: 0xa47a55,
  rock: 0x7d6c5f,
  track: 0xc49a68,
  sheet: 0x868a8c,
  sky: 0xbfe0ea,
};

export function paint(color: number, metalness = 0, roughness = 0.75): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const box = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh =>
  mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);

type Point = [number, number, number];

export function tube(from: Point, to: Point, radius: number, material: THREE.Material): THREE.Mesh {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const m = mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 10), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  return m;
}

/** Frees the GPU memory of everything under `root`. */
export function dispose(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    for (const m of [o.material].flat() as THREE.Material[]) m.dispose();
  });
}
