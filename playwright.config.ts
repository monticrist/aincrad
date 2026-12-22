import { defineConfig } from '@playwright/test';

/**
 * Browser verification. Runs an isolated server (in-memory DB) + Vite on dedicated ports so it never touches
 * the developer's local database. Uses the installed Chrome channel.
 */
/** E2E_SLOT=1,2,… gives a run its own ports and output, so viewports can run side by side (--project=…). */
const SLOT = Number(process.env.E2E_SLOT ?? 0);
const API_PORT = 8799 + SLOT * 10;
const WEB_PORT = 5199 + SLOT * 10;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: SLOT ? `test-results/slot-${SLOT}` : 'test-results',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  // one shared in-memory server serves all 40 runs; later tests see more background work (idle hunters, battles)
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'chrome',
    locale: 'ko-KR',
    colorScheme: 'dark',
  },
  webServer: [
    {
      command: 'npm run dev --workspace=@aincrad/server',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: 'pglite://memory',
        PUBLIC_ORIGIN: `http://localhost:${WEB_PORT}`,
        DEV_LOGIN: 'true',
        AUTH_RATE_MAX: '1000',
        RATE_MAX: '5000',
        NODE_ENV: 'development',
      },
    },
    {
      command: 'npm run dev --workspace=@aincrad/web -- --bypass-lock',
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      env: { PORT: String(WEB_PORT), API_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
  projects: [
    { name: 'desktop-1920', use: { viewport: { width: 1920, height: 1080 } } },
    { name: 'desktop-1366', use: { viewport: { width: 1366, height: 768 } } },
    { name: 'tablet-768', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
});
