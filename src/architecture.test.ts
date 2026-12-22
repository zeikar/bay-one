import { expect, it } from 'vitest';

// VISION.md: the simulation knows nothing about the screen, so it can move to a server or another client.
it('the simulation imports only itself and the physics engine', () => {
  const files = import.meta.glob<string>(['./sim/*.ts', '!./sim/*.test.ts'], { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(files).length).toBeGreaterThan(0);
  for (const [file, source] of Object.entries(files)) {
    const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    const outside = imports.filter((from) => !from.startsWith('./') && from !== '@dimforge/rapier2d-deterministic-compat');
    expect(outside, file).toEqual([]);
    expect(source, file).not.toMatch(/Math\.random|\bDate\b|performance\.|\bdocument\b|\bwindow\b/);
  }
});
