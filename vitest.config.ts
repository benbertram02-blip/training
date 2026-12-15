import { defineConfig } from 'vitest/config';

// Alle Datums-Tests laufen in deutscher Zeitzone, damit Zeitumstellung und
// Mitternacht realistisch geprüft werden.
process.env.TZ = 'Europe/Berlin';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['src/test-setup.ts'],
    env: { TZ: 'Europe/Berlin' },
  },
});
