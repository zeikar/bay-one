import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/bay-one/',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
