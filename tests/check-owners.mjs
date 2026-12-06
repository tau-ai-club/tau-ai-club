// Playbook file v1.3.0 — change it through playbook-update, not by hand.
// Owner check (from IBL's check-owners). Lists the files this branch changed against main and FAILS when:
//   a changed file is in no area of docs/OWNERS.json, or (with a role) a file is outside that role's areas.
//   node tests/check-owners.mjs                  -> every changed file has an owner (runs in npm run check, fast)
//   node tests/check-owners.mjs --role builder   -> the manager runs this before merging a builder's branch
// Plain Node + git. Last line: PASS / FAIL.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const git = (...a) => { try { return execFileSync("git", a, { encoding: "utf8" }).trim(); } catch { return ""; } };
if (!existsSync("docs/OWNERS.json")) { console.log("FAIL docs/OWNERS.json is missing"); process.exit(1); }
const { areas } = JSON.parse(readFileSync("docs/OWNERS.json", "utf8"));
const base = arg("--base") || (git("rev-parse", "--verify", "-q", "main") ? "main" : "master");
const role = arg("--role"); // only when asked: one branch may hold the tester's test and the builder's code
const known = new Set(areas.flatMap((a) => a.owners));
const toRe = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "\u0001").replace(/\*\*/g, "\u0002").replace(/\*/g, "[^/]*").replace(/\u0001/g, "(?:.*/)?").replace(/\u0002/g, ".*") + "$");
const areaOf = (f) => areas.find((a) => a.files.some((g) => toRe(g).test(f)));
const changed = [...new Set([
  ...git("diff", "--name-only", `${base}...HEAD`).split("\n"),
  ...git("diff", "--name-only", "HEAD").split("\n"),
  ...git("ls-files", "--others", "--exclude-standard").split("\n"),
].filter(Boolean))];
const bad = [];
for (const f of changed) {
  const a = areaOf(f);
  if (!a) bad.push(`no owner: ${f} (add it to docs/OWNERS.json)`);
  else if (role && known.has(role) && !a.owners.includes(role)) bad.push(`${role} changed ${f}, owned by ${a.owners.join("/")} (${a.name})`);
}
bad.forEach((b) => console.log("  " + b));
console.log(bad.length ? `FAIL ${bad.length} owner problem(s) in ${changed.length} changed files` : `PASS ${changed.length} changed files, all with the right owner${role ? " (role " + role + ")" : ""}`);
process.exit(bad.length ? 1 : 0);
