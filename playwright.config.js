// Playwright e2e for the local harness (e2e/harness.html).
// The harness bundles the real src/frontend/index.jsx and runs the real
// core engine behind mock Forge adapters — user-side proof the app
// works, labelled local; it is not live Atlassian evidence
// (docs/EVIDENCE.md carries that). See docs/TESTING.md.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.js',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  outputDir: './e2e/artifacts/test-results',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/build.mjs && node e2e/serve.mjs',
    url: 'http://127.0.0.1:4173/harness.html',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
