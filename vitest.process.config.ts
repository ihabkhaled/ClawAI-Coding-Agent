import { defineConfig } from 'vitest/config';

/**
 * The real-process lane. Not part of `npm test`: it starts throwaway containers
 * and local servers and needs Docker. Run it with `npm run test:live-process`.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/live-process/**/*.live.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 240_000,
  },
});
