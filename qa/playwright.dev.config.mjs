// Runs the Developer's e2e suite (src/web/e2e) READ-ONLY against the QA release build
// (qa/.out/dist served by `vite preview` on :4183; since M2 the suite's URL asserts accept any port).
// No @playwright/test import here: the suite resolves it from the root workspace.
// updateSnapshots 'none' → baselines are compared, never written.
const PORT = Number(process.env.QA_DEV_PORT ?? 4183); // not 4173: other worktrees run the dev suite there
import { fileURLToPath } from 'node:url';
// fileURLToPath, not .pathname: on Windows .pathname is /D:/… which node resolves to D:\D:\….
const here = fileURLToPath(new URL('.', import.meta.url)).replace(/\\/g, '/');
export default {
  testDir: here + '../src/web/e2e',
  outputDir: here + '.out/dev-results',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  reporter: [['line']],
  updateSnapshots: 'none',
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  expect: { toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.02 } },
  use: {
    baseURL: `http://localhost:${PORT}`,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.8010.12 Mobile Safari/537.36',
    viewport: { width: 412, height: 839 }, screen: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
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
    command: `npx vite preview --outDir ${here}.out/dist --port ${PORT} --strictPort`,
    cwd: here + '../src/web',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'ignore',
  },
};
