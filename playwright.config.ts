import { defineConfig } from '@playwright/test';

/** Abläufe im echten Browser, mit gebauter App (wie später auf dem Handy). */
const phone = {
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  locale: 'de-DE',
  timezoneId: 'Europe/Berlin',
};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'klein-375', use: { ...phone, viewport: { width: 375, height: 667 } } },
    { name: 'gross-430', use: { ...phone, viewport: { width: 430, height: 932 } } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
