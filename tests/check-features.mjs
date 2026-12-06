// Playbook file v1.3.0 — change it through playbook-update, not by hand.
// Every feature in tests/FEATURES.md must have a click-through test in tests/e2e whose title starts with "feature: <name>".
// Fast step in `npm run check`: a feature with no test is a FAIL. Last line: PASS / FAIL.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const list = existsSync("tests/FEATURES.md") ? readFileSync("tests/FEATURES.md", "utf8") : "";
const features = list.split("\n")
  .filter((l) => l.startsWith("|") && !/^\|\s*-/.test(l) && !/^\|\s*Feature\s*\|/.test(l))
  .map((l) => l.split("|")[1].trim())
  .filter((n) => n && !n.startsWith("(example)"));
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
const specs = walk("tests/e2e").filter((f) => /\.(spec|test)\.[mc]?[jt]s$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
const missing = features.filter((n) => !specs.includes(`feature: ${n}`));
if (!features.length) { console.log("FAIL tests/FEATURES.md lists no features"); process.exit(1); }
for (const n of missing) console.log(`  no click-through test for: ${n}`);
console.log(missing.length ? `FAIL ${missing.length} of ${features.length} features have no test` : `PASS all ${features.length} features have a click-through test`);
process.exit(missing.length ? 1 : 0);
