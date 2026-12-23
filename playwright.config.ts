import { defineConfig } from '@playwright/test';

// Chromium stays the default. CLAW_PLAYWRIGHT_BROWSER=firefox or webkit runs the same page tests
// in that engine.
const engines = ['chromium', 'firefox', 'webkit'] as const;
const requested = process.env.CLAW_PLAYWRIGHT_BROWSER ?? 'chromium';
const engine = engines.find((candidate) => candidate === requested);
if (engine === undefined) {
  throw new Error(
    `CLAW_PLAYWRIGHT_BROWSER must be one of ${engines.join(', ')}, got "${requested}".`,
  );
}

export default defineConfig({
  expect: {
    timeout: 5_000,
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01,
    },
  },
  fullyParallel: false,
  reporter: [['list']],
  testDir: './tests/playwright',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    browserName: engine,
    colorScheme: 'dark',
    contextOptions: {
      reducedMotion: 'reduce',
    },
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-webview-fixture.mjs',
    port: 4178,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
