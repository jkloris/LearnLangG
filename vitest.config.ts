import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (pkg: string): string =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against workspace sources, no build step needed.
    alias: {
      '@sprachzoo/core': src('core'),
      '@sprachzoo/lang-de': src('lang-de'),
      '@sprachzoo/theme-zoo': src('theme-zoo'),
      '@sprachzoo/theme-castle': src('theme-castle'),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts'],
  },
});
