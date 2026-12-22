import { expect, it } from 'vitest';

// VISION.md: the simulation knows nothing about the screen, so it can move to a server or another client.
it('the simulation imports only itself and the physics engine', () => {
  const files = import.meta.glob<string>(['./sim/*.ts', '!./sim/*.test.ts'], { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(files).length).toBeGreaterThan(0);
  for (const [file, source] of Object.entries(files)) {
    const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    const outside = imports.filter((from) => !from.startsWith('./') && from !== '@dimforge/rapier3d-deterministic-compat');
    expect(outside, file).toEqual([]);
    // Machines come out of the rules. The rules don't know any of them.
    expect(source, file).not.toMatch(/\b(car|cars|vehicle|steer\w*|walker|crane)\b/i);
    expect(source, file).not.toMatch(/Math\.random|\bDate\b|performance\.|\bdocument\b|\bwindow\b/);
  }
});
