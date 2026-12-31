import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['src/test-setup.ts'],
    // Whole galaxies are simulated, which takes far longer on a busy machine
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
