// Playbook template v1.0.1, filled by playbook-adopt (06.12.2026). Yours: the Playbook never overwrites it.
// The steps `npm run check` runs, in order (tests/run-all.mjs reads this file). See the Playbook template for the fields.
// Our own suites stay in tests/suites.mjs (the old run-all, unchanged); each step below calls one of its parts.
// suites.mjs picks its own free ports per worktree, so these steps ignore PORT/PORT_2.
// Fast steps (npm run check:fast, the Stop hook, cap 90 s): owners + db (~10 s). tsc+eslint (~45 s) also runs after
// every edit through the PostToolUse hook, so it stays in the full check only.
export const steps = [
  { name: "owners", cmd: "node tests/check-owners.mjs --base origin/main", fast: true },
  { name: "db", cmd: "node tests/suites.mjs --only=db", fast: true },
  { name: "tsc", cmd: "node tests/suites.mjs --only=tsc,eslint" },
  { name: "m1", cmd: "node tests/suites.mjs --only=m1", timeoutSec: 2400 },
  { name: "m2", cmd: "node tests/suites.mjs --only=m2", timeoutSec: 1200 },
  { name: "m3", cmd: "node tests/suites.mjs --only=m3", timeoutSec: 1200 },
  { name: "features", cmd: "node tests/suites.mjs --only=features", timeoutSec: 1200 },
  // Word check (Playbook 1.4): tests/e2e/copy.spec.mjs on the feature server, own ports from the run. Wordy live screens are test.fail (tests/COPY.json).
  { name: "copy", cmd: "node node_modules/@playwright/test/cli.js test -c tests/playwright.copy.config.ts", env: (p) => ({ FEATURES_PORT: p.PORT_3, FEATURES_DB_PORT: p.PORT_4 }), timeoutSec: 1200 },
];
