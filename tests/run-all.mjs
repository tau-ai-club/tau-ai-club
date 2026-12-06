// Playbook file v1.0.1 — change it through playbook-update, not by hand.
// Source: tau-ai-club-build/tests/run-all.mjs (port block per worktree, kill tree, one last line) and
//         meal-planner-app/tests/run-all.mjs (simple suites). Generic: the steps live in tests/steps.mjs.
//
// One command for every check. Run it from the project root:
//   node tests/run-all.mjs                  all steps in order; stops at the first failure
//   node tests/run-all.mjs --fast           only steps marked fast (unit tests, quick static checks)
//   node tests/run-all.mjs --only=unit,lint just these steps (names come from tests/steps.mjs)
//   node tests/run-all.mjs --keep-going     run every step even after a failure
//
// The LAST line is always "PASS ..." (exit 0) or "FAIL ..." (exit 1; exit 2 if the call itself was wrong).
// A step is { name, cmd, fast?, env?, timeoutSec? }. cmd runs through the shell in the project root.
// env is an object, or a function (ports) => object for a suite that reads its own port name:
//   env: (p) => ({ E2E_PORT: p.PORT })
// Parallel copies (worktrees): every run picks its own block of free ports (a hash of the folder path decides where
// to start looking) and gives them to each step as PORT, PORT_2, PORT_3, PORT_4 (and PORT_BASE).
// Full logs of each step: node_modules/.cache/run-all/<step>.log
import { spawn, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, createWriteStream } from "node:fs";
import net from "node:net";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const args = process.argv.slice(2);
const fast = args.includes("--fast");
const keepGoing = args.includes("--keep-going");
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",").filter(Boolean);
const logDir = join(root, "node_modules", ".cache", "run-all");
mkdirSync(logDir, { recursive: true });

// ---------- ports ----------
const free = (port) =>
  new Promise((ok) => {
    const s = net.createServer();
    s.once("error", () => ok(false));
    s.listen({ port, host: "0.0.0.0", exclusive: true }, () => s.close(() => ok(true)));
  });
async function pickPorts() {
  const wanted = 8;
  let start = 4000 + (parseInt(createHash("sha1").update(root.toLowerCase()).digest("hex").slice(0, 6), 16) % 1500) * wanted;
  for (let tries = 0; tries < 200; tries++, start += wanted) {
    if (start + wanted > 65000) start = 4000;
    const checks = await Promise.all(Array.from({ length: wanted }, (_, i) => free(start + i)));
    if (checks.every(Boolean)) return start;
  }
  throw new Error("no free block of ports found");
}

// ---------- running a step ----------
const kids = new Set();
const killTree = (c) => {
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${c.pid} /T /F`, { stdio: "ignore" });
    else c.kill("SIGTERM");
  } catch {}
};
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { kids.forEach(killTree); process.exit(130); });

function run(step, env) {
  return new Promise((done) => {
    const log = createWriteStream(join(logDir, `${step.name}.log`));
    let out = "";
    let timedOut = false;
    const c = spawn(step.cmd, { cwd: root, shell: true, env: { ...process.env, ...env, ...((typeof step.env === "function" ? step.env(env) : step.env) ?? {}) }, stdio: ["ignore", "pipe", "pipe"] });
    kids.add(c);
    const timer = setTimeout(() => { timedOut = true; killTree(c); }, (step.timeoutSec ?? 900) * 1000);
    const take = (d) => { log.write(d); out = (out + d).slice(-200_000); };
    c.stdout.on("data", take);
    c.stderr.on("data", take);
    c.on("close", (code) => {
      clearTimeout(timer);
      kids.delete(c);
      log.end();
      if (timedOut) out += `\n[run-all] step "${step.name}" was stopped after ${step.timeoutSec ?? 900} s`;
      done({ ok: code === 0 && !timedOut, out });
    });
  });
}
const tail = (out, n = 25) => out.trim().split("\n").slice(-n).join("\n");
const secs = (ms) => `${(ms / 1000).toFixed(1)}s`;

// ---------- the steps ----------
let steps;
try {
  steps = (await import(pathToFileURL(join(root, "tests", "steps.mjs")).href)).steps;
  if (!Array.isArray(steps)) throw new Error("tests/steps.mjs must export `steps` (an array)");
} catch (e) {
  console.log(`\nFAIL: cannot read tests/steps.mjs: ${e.message}`);
  process.exit(2);
}
if (only) {
  const unknown = only.filter((n) => !steps.some((s) => s.name === n));
  if (unknown.length) {
    console.log(`\nFAIL: unknown step(s) ${unknown.join(", ")}. Known: ${steps.map((s) => s.name).join(", ") || "none"}`);
    process.exit(2);
  }
}
const chosen = steps.filter((s) => (!only || only.includes(s.name)) && (!fast || s.fast));

const base = await pickPorts();
const env = { PORT_BASE: String(base), PORT: String(base), PORT_2: String(base + 1), PORT_3: String(base + 2), PORT_4: String(base + 3), NODE_ENV: "test" };
console.log(`run-all in ${root}  (${fast ? "fast, " : ""}${chosen.length} step(s), ports ${base}-${base + 7}; logs in node_modules/.cache/run-all/)`);

const t0 = Date.now();
const passed = [];
const failed = [];
for (const s of chosen) {
  const t = Date.now();
  process.stdout.write(`> ${s.name} ... `);
  const r = await run(s, env);
  console.log(`${r.ok ? "ok" : "FAILED"} (${secs(Date.now() - t)})`);
  if (r.ok) passed.push(s.name);
  else {
    console.log(tail(r.out));
    failed.push(s.name);
    if (!keepGoing) break;
  }
}
const total = secs(Date.now() - t0);
if (failed.length) {
  console.log(`\nFAIL at ${failed.join(", ")} after ${total}. Passed before that: ${passed.join(", ") || "nothing"}. Log: node_modules/.cache/run-all/${failed[0]}.log`);
  process.exit(1);
}
console.log(`\nPASS in ${total}: ${passed.length ? passed.join(", ") : "no steps to run"}`);
