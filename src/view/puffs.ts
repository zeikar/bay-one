import * as THREE from 'three';

const COUNT = 60;

interface Puff {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  size: number;
}

/** Smoke from the motor and dust from spinning tyres. */
export class Puffs {
  readonly root = new THREE.Group();
  private readonly puffs: Puff[] = [];
  private next = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(canvas);
    for (let i = 0; i < COUNT; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      sprite.visible = false;
      this.root.add(sprite);
      this.puffs.push({ sprite, velocity: new THREE.Vector3(), age: 0, life: 0, size: 0 });
    }
  }

  add(at: THREE.Vector3, color: number, size: number, velocity: THREE.Vector3, life: number): void {
    const p = this.puffs[this.next]!;
    this.next = (this.next + 1) % COUNT;
    p.sprite.visible = true;
    p.sprite.position.copy(at);
    p.sprite.material.color.setHex(color);
    p.velocity.copy(velocity);
    p.age = 0;
    p.life = life;
    p.size = size;
  }

  update(dt: number): void {
    for (const p of this.puffs) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      const t = p.age / p.life;
      p.sprite.visible = t < 1;
      p.sprite.position.addScaledVector(p.velocity, dt);
      p.sprite.scale.setScalar(p.size * (0.4 + t));
      p.sprite.material.opacity = 0.65 * (1 - t);
    }
  }

  clear(): void {
    for (const p of this.puffs) p.sprite.visible = false;
  }
}
