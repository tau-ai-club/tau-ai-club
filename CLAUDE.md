# TAU AI Club website: map for agents

The official site of the TAU AI Club (Tel Aviv University), Cohort 02, 2026–27.
Stack: Next.js 16 + React 19 + Tailwind 4 + Supabase, pnpm. Languages: Hebrew (default, RTL) and English. Hosting: Vercel (main = production, `https://tauaiclub.com`).
Read this map, then only the files your job touches. Spec: `docs/SPEC.md`. Plan: `docs/PLAN.md`. Board: `tasks/BOARD.md`. Team and lanes: `docs/TEAM.md`. Words: `GLOSSARY.md`. Your facts: `docs/AGENT-FACTS.md`. Full rules (stack, folders, content, i18n/RTL, caching, security, design, git, agents): **`docs/RULES.md`**.

**Before any task, read `docs/DECISIONS.md`.** It lists what the user already approved. Don't change or replace any of it without asking. If another doc disagrees, DECISIONS.md wins; say so in your report. Only work on a task that is on the board with your name, only on its files. Only the manager merges to main.

@AGENTS.md

## Commands
- `npm run check`: everything (db, tsc+eslint, e2e m1/m2/m3, owners). The last line is PASS or FAIL.
- `npm run check:fast`: owners + db check. Runs by itself when an agent says "done".
- One step: `node tests/run-all.mjs --only=<name>`. Old runner with its suites: `node tests/suites.mjs --only=db,tsc,eslint,m1,m2,m3`.
- `pnpm dev` (needs `.env.local`) · `pnpm dev:fixtures` (seed data, no Supabase) · `pnpm db:check` after any SQL.
- pnpm on this Windows machine: `npx pnpm@12.18.0 …`. A hook runs ESLint + `tsc --noEmit` after every Edit/Write.

## Who owns what
`docs/OWNERS.json` is the source; the check fails on a file with no owner.

| File(s) | What | Owner |
|---|---|---|
| `docs/`, `tasks/`, `CLAUDE.md`, `HANDOVER.md`, `GLOSSARY.md`, `.claude/` | the written plan | manager |
| `brand/`, `design/`, `src/app/tokens.css` | look and brand | designer |
| `tests/`, `qa/`, `playwright.config.ts` | checks and journeys | qa |
| auth routes and helpers | sign-in and access | auth, builder |
| `src/`, `public/`, `scripts/`, `supabase/`, `messages/` | app code | builder |
| `public/summit/` (+ `src/app/summit/route.ts`) | the standalone /summit page. **To update:** replace `public/summit/index.html` and `img/` with the new files (keep `img/…` relative paths), rebuild. Skipped by `src/proxy.ts`; own CSP in `next.config.ts` | builder |

## Two lanes
- **Full lane** (new feature, database, sign-in, member data): spec with "Done when", failing test, smallest change, `npm run check`, security check, design check, review, ask before deploy.
- **Fast lane** (small change inside one owner's files): failing test, change, `npm run check`, one review.

## Rules easy to break
- **Tests are never deleted, skipped or loosened to go green.** Fix the code, or ask.
- **No secret in any file, ever.** `.env*` and `.mcp.json` stay out of git (a hook blocks them).
- **Applied migrations are never edited** (listed in `supabase/migrations/.applied`). Add a new one.
- **One change, under about 300 lines, on its own branch.**
- **Deploys and database changes always ask first.** Rollback: `docs/DEPLOY.md`.
- **Write each decision down in the same step** in `docs/DECISIONS.md`.
- **"Success" is not proof.** Read back the file, row or live page before saying done.
- **Speaker contact data never reaches public responses.** RLS on every table; the UI is never the boundary.
- **Logical CSS only** (`ms-/me-/ps-/pe-/start-/end-`), times in Asia/Jerusalem, content lives in Supabase, never hardcoded.
- **Founder names and real member data never go in git, tests or screenshots.**
- **Short words.** One line beats a paragraph; limits in `docs/SHORT-WORDS.md`, checked by `tests/COPY.json`. Text on live screens is never cut without Yonatan's yes.
- **Windows:** no `node_modules` links between copies; tests run isolated (`tests/run-isolated.mjs`).

## This project
- Two Supabase projects: dev (local + Preview) and prod (Production only).
- Next 16 differs from older versions: read `node_modules/next/dist/docs/` first; `middleware.ts` is `src/proxy.ts`.
- Handover: `HANDOVER.md`. Old board (history): `docs/WORK-BOARD.md`.
