// Playbook file v1.0.0 — change it through playbook-update, not by hand.
// PreToolUse hook for Edit|Write|MultiEdit|Read. Exit 2 blocks the call and tells the agent why (stderr).
//   - Edit/Write/MultiEdit: blocks .env*, .mcp.json, and migrations already applied
//     (a file name listed in supabase/migrations/.applied, one per line, # for comments).
//   - Read: blocks .env* and .mcp.json (secrets must never enter a chat).
// .env.example / .env.sample / .env.template are allowed: they hold names, never values.
// Pattern from tau-ai-club/.claude/hooks/lint-typecheck.mjs (stdin JSON, exit 2). Node only, no packages.
import { existsSync, readFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;
let data;
try { data = JSON.parse(input); } catch { process.exit(0); }

const tool = data?.tool_name;
const file = data?.tool_input?.file_path ?? data?.tool_input?.notebook_path;
if (!file || typeof file !== "string") process.exit(0);

const root = resolve(process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd());
const abs = resolve(root, file);
const name = basename(abs).toLowerCase();
const isEdit = ["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool);
const isRead = tool === "Read";
if (!isEdit && !isRead) process.exit(0);

const block = (why) => {
  process.stderr.write(`Blocked: ${why}\n`);
  process.exit(2);
};

const envExample = /^\.env\.(example|sample|template)$/;
if ((name === ".env" || name.startsWith(".env.")) && !envExample.test(name)) {
  block(`${basename(abs)} holds secrets. Never ${isRead ? "read" : "edit"} it. Ask the owner for the variable NAME, and he pastes the value himself.`);
}
if (name === ".mcp.json") {
  block(`.mcp.json holds personal tokens. Never ${isRead ? "read" : "edit"} it. The owner edits it himself.`);
}

if (isEdit) {
  const rel = relative(root, abs).replace(/\\/g, "/");
  if (/^supabase\/migrations\//.test(rel)) {
    const listFile = join(root, "supabase", "migrations", ".applied");
    if (existsSync(listFile)) {
      const applied = readFileSync(listFile, "utf8")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => basename(l).toLowerCase());
      if (applied.includes(name)) {
        block(`${basename(abs)} is already applied to a database. Never edit an applied migration: add a new migration (with its undo file) instead.`);
      }
    }
  }
}
process.exit(0);
