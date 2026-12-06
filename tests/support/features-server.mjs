// Starts what the feature tests need, as one process (used by tests/playwright.features.config.ts):
//   1. the feature backend (tests/support/feature-db.mjs: real migrations on PGlite + a Supabase-shaped API),
//   2. `next build` and `next start` with the members area on, pointing at that backend.
// No Docker, no network, no real Supabase. Ports: FEATURES_DB_PORT (backend), FEATURES_PORT (the site).
import { spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const DB = Number(process.env.FEATURES_DB_PORT) || 3801;
const APP = Number(process.env.FEATURES_PORT) || 3800;
const NEXT = process.env.NEXT_BIN || resolve(root, "node_modules/next/dist/bin/next");
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  AUTH_ENABLED: "true",
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${DB}`,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fake",
  // The site's own clock, pinned (outside production only): after the 2 Dec meetup, before Zero to Hero 3.
  DEBUG_NOW: "2026-12-08T12:00:00+02:00",
  NEXT_PUBLIC_SITE_URL: `http://localhost:${APP}`,
};
delete env.USE_FIXTURES;
delete env.DATA_SOURCE;

const kids = [];
const killAll = () => {
  for (const c of kids) {
    try {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(c.pid), "/T", "/F"], { stdio: "ignore" });
      else c.kill("SIGTERM");
    } catch {}
  }
};
for (const sig of ["SIGINT", "SIGTERM", "exit"]) process.on(sig, () => { killAll(); if (sig !== "exit") process.exit(0); });

const run = (args, extra = {}) => {
  const c = spawn(process.execPath, args, { cwd: root, env: { ...env, ...extra }, stdio: ["ignore", "inherit", "inherit"] });
  kids.push(c);
  return c;
};

const db = run(["tests/support/feature-db.mjs"], { REPO: root, FEATURE_DB_PORT: String(DB) });
db.on("exit", (code) => { console.error("feature backend exited", code); process.exit(1); });
for (let i = 0; i < 240; i++) {
  try { if ((await fetch(`http://127.0.0.1:${DB}/__who`)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
const build = spawnSync(process.execPath, [NEXT, "build"], { cwd: root, env, stdio: "inherit" });
if (build.status !== 0) { killAll(); process.exit(build.status ?? 1); }
const app = run([NEXT, "start", "-p", String(APP)]);
app.on("exit", (code) => { killAll(); process.exit(code ?? 0); });
