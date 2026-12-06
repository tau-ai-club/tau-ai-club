// Playbook file v1.0.0 — change it through playbook-update, not by hand.
// Stop hook. When an agent says "done", run `npm run check:fast`. If it fails, exit 2 with the last 30 lines
// on stderr, so the agent keeps working instead of stopping.
// Pattern from tau-ai-club/.claude/hooks/lint-typecheck.mjs. Node only, no packages.
//
// Exits 0 (lets the agent stop) when: stdin JSON has stop_hook_active true (no loops), there is no package.json,
// or package.json has no check:fast script. Time cap 90 s (a stuck check counts as a failure, once).
import { spawn, execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CAP_MS = 90_000;

let input = "";
for await (const chunk of process.stdin) input += chunk;
let data = {};
try { data = JSON.parse(input || "{}"); } catch { /* no usable stdin: treat as a normal first stop */ }
if (data.stop_hook_active === true) process.exit(0);

const cwd = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
const pkgPath = join(cwd, "package.json");
if (!existsSync(pkgPath)) process.exit(0);
try {
  if (!JSON.parse(readFileSync(pkgPath, "utf8"))?.scripts?.["check:fast"]) process.exit(0);
} catch { process.exit(0); }

const child = spawn("npm run check:fast", { cwd, shell: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } });
let out = "";
const take = (d) => { out = (out + d).slice(-100_000); };
child.stdout.on("data", take);
child.stderr.on("data", take);

let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    else child.kill("SIGTERM");
  } catch {}
}, CAP_MS);

child.on("close", (code) => {
  clearTimeout(timer);
  if (code === 0 && !timedOut) process.exit(0);
  const last = out.trim().split("\n").slice(-30).join("\n");
  const why = timedOut ? `npm run check:fast did not finish in ${CAP_MS / 1000} s and was stopped.` : "npm run check:fast failed.";
  process.stderr.write(`${why} Fix it before you stop. Last 30 lines:\n\n${last}\n`);
  process.exit(2);
});
