// QA 2.0 suite (qa/tests/v20, M7 "Calm and big") against the release build (qa/.out/dist) served by `vite preview`.
// No Worker: every /api call is stubbed per test (qa/tests/v20/h20.ts). The two-build migration test serves
// qa/.out/dist-13 (tag v1.3.0) and qa/.out/dist from its own in-test server on an OS-assigned port.
import { defineConfig, devices } from '@playwright/test';
const PORT = Number(process.env.QA_V20_PORT ?? 4187);
export default defineConfig({
  testDir: 'tests/v20',
  testIgnore: /regression-m[45]\.spec\.ts$/, // need the real Worker: playwright.config.ts (gate step `regression`)
  outputDir: '.out/v20-results',
  timeout: 45_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: Number(process.env.QA_V20_WORKERS ?? 4),
  reporter: [['line'], ['json', { outputFile: '.out/v20-results.json' }]],
  updateSnapshots: 'none',
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Pixel 7'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Singapore',
    geolocation: { latitude: 1.33465, longitude: 103.8491, accuracy: 10 },
    // 2.0.2: a phone that already allowed the mic (headless Chromium otherwise reports it 'denied', and the app then
    // shows the how-to-allow sheet instead of starting recognition — e2e/mic-202 covers the prompt and denied paths).
    permissions: ['geolocation', 'microphone'],
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npx vite preview --outDir ${__dirname}/.out/dist --port ${PORT} --strictPort`,
    cwd: `${__dirname}/../src/web`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'ignore',
  },
});
