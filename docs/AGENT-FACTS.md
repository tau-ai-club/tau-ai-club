<!-- Playbook template v1.0.0, created by playbook-adopt 06.12.2026. Yours: the Playbook never overwrites it. -->
# Agent facts

Project facts only, no general advice. Each agent starts by reading `CLAUDE.md` and its own section here.
The manager keeps it current. Who does what: `docs/TEAM.md`. Who owns which files: `docs/OWNERS.json`.

## manager
- Chat "tau-manager" on Opus. Reports to Yonatan in short plain Hebrew. Never builds: builds go to builder / designer / qa on Sonnet.
- Only the manager merges. Main = live on Vercel (about 3 min). A push to main needs Yonatan's OK each time.
- Every approval goes into `docs/DECISIONS.md` at once (newest row on top).
- Supabase SQL: on the clipboard, a NEW query, then verify with a read-only query. Never edit a migration after it is on prod (`supabase/migrations/.applied`).
- Yair owns pAIr and Ido owns summaries: their version wins.

## tester (the project's `qa` agent)
- Suites: m1 (`playwright.config.ts`), m2 and m3 (`tests/playwright.m*.config.ts`), db (`scripts/check-db.mjs`, PGlite). One command: `npm run check`.
- Fake data only (`USE_FIXTURES=1`, seed, mock DB). Fake people use `@example.test`. No founder names in tests or screenshots.
- Phone 390 and desktop 1280+, Hebrew and English. Pin "now" with `DEBUG_NOW`.
- `node tests/run-isolated.mjs <suite>` tests a frozen copy of HEAD while other chats edit.

## security-checker (the "tau-security" chat)
- Private data: speaker contacts, member phones and emails, Luma guest lists, feedback authors (founders see answers without names).
- Reviews anything touching auth, DB, API or new dependencies before merge. Read-only on prod.
- Keys by name only: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY (server only), AUTH_ENABLED.

## design-checker (the project's `designer` agent)
- Look rules: `CLAUDE.md` "Design and motion", tokens in `src/app/tokens.css` (frozen, changes need Yonatan's OK), Yonatan's taste in `~/.claude/design-taste/TASTE.md`.
- Every look question goes to Yonatan as pictures of each option (a live artifact). Fonts: IBM Plex Sans Hebrew; Silkscreen only for Latin eyebrows.

## rules-checker
- The next meetup = the first published event with `ends_at > now`; it switches at 20:00 Israel time (`classifyEvents()` in `src/lib/events.ts`).
- One feedback answer per member per meetup, open only once the meetup starts. Toolbox: 8 image uploads a day per member.

## pre-deploy
- Vercel deploys `main` (production) and every branch (preview). Rollback: Vercel → Deployments → the last good one → Promote to Production.
- Run `npm run check` (PASS) before a push. A migration goes to prod (Yonatan runs the SQL) BEFORE the code that needs it.
