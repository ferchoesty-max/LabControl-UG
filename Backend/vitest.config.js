import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: [['text', { skipFull: false }], 'lcov', 'json-summary'],
      include: ['src/services/**', 'src/middlewares/**'],
      thresholds: { lines: 60 }
    }
  }
});
