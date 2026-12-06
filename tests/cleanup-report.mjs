// Playbook file v1.3.0 — change it through playbook-update, not by hand.
// Weekly clean-up report (manager, Sundays). Lists old work copies and branches; deletes NOTHING.
// The manager shows the list to Yonatan; on his yes, removes merged worktrees with `git worktree remove` (folders go to the
// Recycle Bin rule: list first, confirm first). Also flags `local_…` session ids written in project files (they go stale).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const git = (...a) => { try { return execFileSync("git", a, { encoding: "utf8" }).trim(); } catch { return ""; } };
const main = git("rev-parse", "--verify", "-q", "main") ? "main" : "master";
const merged = new Set(git("branch", "--merged", main, "--format=%(refname:short)").split("\n").filter(Boolean));
const trees = git("worktree", "list", "--porcelain").split("\n\n").filter(Boolean).slice(1).map((b) => ({
  path: (b.match(/^worktree (.*)$/m) || [])[1], branch: ((b.match(/^branch refs\/heads\/(.*)$/m) || [])[1]) || "(detached)",
}));
const ready = trees.filter((t) => merged.has(t.branch));
console.log(`Work copies: ${trees.length}, already merged into ${main} (safe to remove): ${ready.length}`);
ready.forEach((t) => console.log(`  merged  ${t.branch}  ${t.path}`));
const stale = [...merged].filter((b) => b !== main && !trees.some((t) => t.branch === b));
console.log(`Merged branches with no work copy (safe to delete): ${stale.length}`);
stale.slice(0, 30).forEach((b) => console.log("  " + b));
const ids = [];
const scan = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) {
  if (["node_modules", ".git", ".qa-snapshot", "worktrees", "test-results"].includes(e.name)) continue;
  const p = join(d, e.name);
  if (e.isDirectory()) scan(p); else if (/\.(md|json)$/.test(e.name) && statSync(p).size < 500000 && /local_[0-9a-f]{8}-/.test(readFileSync(p, "utf8"))) ids.push(p);
} };
scan(".");
console.log(`Files holding chat session ids (they go stale; keep names, not ids): ${ids.length}`);
ids.forEach((p) => console.log("  " + p));
