import { defineConfig } from "@playwright/test";

/**
 * Feature click-through tests (tests/e2e/features, titled "feature: <name>"; the list is tests/FEATURES.md).
 * Runs a production build with the members area ON against a local backend (tests/support/features-server.mjs:
 * the real migrations on PGlite, fake people, Supabase-shaped API), so signed-in members, admins and founders can
 * be clicked through without any real project. Desktop first, then mobile (they share one database).
 *   node node_modules/@playwright/test/cli.js test -c tests/playwright.features.config.ts
 */
const PORT = Number(process.env.FEATURES_PORT) || 3800;
export default defineConfig({
  testDir: "e2e/features",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, timezoneId: "Asia/Jerusalem", locale: "he-IL", screenshot: "only-on-failure" },
  outputDir: "../test-results/features",
  webServer: {
    command: `node tests/support/features-server.mjs`,
    cwd: "..",
    url: `http://localhost:${PORT}/en`,
    timeout: 480_000,
    reuseExistingServer: !!process.env.FEATURES_REUSE, // FEATURES_REUSE=1: keep one server running while writing tests
    stdout: "pipe",
    stderr: "pipe",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
