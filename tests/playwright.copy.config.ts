import { defineConfig } from "@playwright/test";

/**
 * Word check (docs/SHORT-WORDS.md, limits in tests/COPY.json): tests/e2e/copy.spec.mjs on the feature server
 * (tests/support/features-server.mjs: the real migrations on PGlite, fake people), desktop 1440 and mobile 390.
 *   node node_modules/@playwright/test/cli.js test -c tests/playwright.copy.config.ts
 *   COPY_REPORT=1 ...  lists every problem and fails nothing
 */
const PORT = Number(process.env.FEATURES_PORT) || 3800;
export default defineConfig({
  testDir: "e2e",
  testMatch: /copy\.spec\.mjs/,
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: "Asia/Jerusalem", locale: "he-IL", screenshot: "only-on-failure" },
  outputDir: "../test-results/copy",
  webServer: {
    command: `node tests/support/features-server.mjs`,
    cwd: "..",
    url: `http://localhost:${PORT}/en`,
    timeout: 480_000,
    reuseExistingServer: !!process.env.FEATURES_REUSE,
    stdout: "pipe",
    stderr: "pipe",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
