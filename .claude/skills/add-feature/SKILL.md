---
name: add-feature
description: The one path for every change in tau-ai-club - spec entry with "Done when", task file and board row, failing test first, smallest change, npm run check, fresh-eyes review, browser check on phone and desktop width, board result, ask before deploy. Use for any new feature, change or bug fix, when Yonatan says "add", "change", "fix", "build" or "/add-feature".
---
<!-- Playbook file v1.0.1 — change it through playbook-update, not by hand. (Marker sits after the frontmatter: a skill must start with it.) -->
<!-- Source: code-craft/PLAYBOOK-PLAN.md 7c.10 (Oz Altagar's talk) + PLAYBOOK.md "the path". -->

# Add a feature

Every change, big or small, takes this path. Yonatan owns the thinking, Claude does the work, evidence decides.

**Models.** The manager (Opus) writes the spec entry, splits the work and picks the model per task. Building = Sonnet. Security, prompts and agent texts = Opus. Checks run on the model in each agent's file. Two failed tries → one model up.

## 1. Write it down
- Small change: ask a short round of questions (one at a time, recommended answer first). Big feature: run the full idea interview first (`idea-interviewer`).
- Any look or flow question → 3 pictures (A/B/C) from `~/.claude/design-taste/`, never words only.
- Add the requirement to `docs/SPEC.md` with a **"Done when"** line he can check. Words from `GLOSSARY.md` only.
- Show it; build only after his yes.

## 2. Task and board
- Copy `tasks/_TEMPLATE.md` to `tasks/<id>.md`: goal, requirements covered, done when, waits for.
- Add a row to `tasks/BOARD.md`: id | task | agent | model | waits for | files claimed | status `in progress` | result.
- Big change → split into tasks under ~300 lines each. Tasks that don't wait for each other can run in parallel (2-3, each in its own worktree).

## 3. Build
- On a branch, never main.
- **Failing test first**: write the test for "Done when", run it, see it fail.
- Then the smallest change that makes it pass. No extras.

## 4. Prove it
1. `npm run check` → last line must be `PASS`. Never delete or skip a test to get there.
2. Fresh-eyes review: a reviewer that didn't write the code runs `/code-review` on the diff. Fix what's real.
3. Browser check: open the page (`.claude/launch.json`), click the journey at **phone width (375px)** and **desktop width**, in each language (Hebrew (default, RTL) and English), record it (screenshots or a short recording), note it in the task file.
4. Run the agent checks that fit (tester, design-checker, security-checker, rules-checker — see `docs/AGENT-FACTS.md`).

## 5. Close
- Board result: ✅ done first time, 🔁n done after n rounds of fixes, 🐞 bug found later. Status `done`.
- Short plain-words summary for Yonatan: what changed, the `PASS` line, what he should click on his phone.
- Update `docs/DECISIONS.md` if anything was decided.
- **Ask before deploy** (Vercel: main = production, branches = previews): preview first, rollback step known. Database changes are migration files, shown before applying, and always ask. Never push without his OK. Secrets: ask for the names, he pastes the values.
