<!-- Playbook template v1.0.0, created by playbook-adopt 06.12.2026 from docs/WORK-BOARD.md (all rows kept). -->
<!-- STATUS RULE (the dashboard tracker parses this column): use ONLY these words — open, in progress, waiting (= waiting for Yonatan), done. Nothing else in the status column. -->
# Board

One table, kept current by the manager. One line per task; each new task also gets `tasks/<id>.md` (copy `_TEMPLATE.md`).
An agent works only on a task that is on this board with its name, and only touches the files claimed for it.

Status: open · in progress · waiting (for Yonatan) · done.
Result: ✅ done and checked · 🔁n sent back n times · 🐞 bug found, see the task file.

| id | task | agent | model | waits for | files claimed | status | result |
|---|---|---|---|---|---|---|---|
| T1 | Build motion + fonts option 1 "דיוק" with option 3's opening film (DECISIONS 23.11): IBM Plex Sans Hebrew via next/font, hero reveal + grid draw-in, cards rise on scroll, border light on hover, home hero canvas film with pause; reduced motion static; next-event card untouched (branch `agent/design`; old status: Ready to merge 23.11 (run-all green)) | tau-designer | | | `src/app/[locale]/layout.tsx`, `src/app/globals.css`, `src/components/home/**` hero/film, card classes in `src/components/{events,site,home}` (visual only); no auth/DB/pAIr/Initiatives | in progress | |
| T2 | UI/UX: motion and fonts, ~3 directions as pictures of home and /me (phone + desktop, Hebrew first), current colours; nothing built until the owner picks (branch `agent/design`; old status: Started 23.11) | tau-designer | | | `design/motion/**` (design only, no `src/`) | in progress | |
| T3 | "Initiatives" (יוזמות) tab: 2–3 options as pictures in the /me look, Hebrew RTL, phone + desktop (header tab, list, one initiative, how a club head posts). Choices shown inside: who sees it, what an initiative holds, "I'm in" (branch `agent/design`; old status: Started 19.11) | tau-designer | | | `design/initiatives/**` (design only, no `src/`) | in progress | |
| T4 | Initiatives (יוזמות), build, in 4 parts: **1. database** (migration, RLS, RPCs, db:check), 2. member pages (/initiatives, propose, "אני בפנים", "שלי", header tab), 3. admin tab (queue: approve with the club switch, return with a note, reject), 4. email on the answer (free Gmail SMTP; needs two env vars from the user). tau-security reviews before merge (branch `agent/build`; old status: Started 19.11 (part 1)) | tau-builder | | | 1: `supabase/migrations/<new>_initiatives.sql`, `scripts/rls-initiatives.mjs`, `scripts/check-db.mjs` (one line), `src/lib/initiatives.ts`. 2–4 add: `src/app/[locale]/initiatives/**`, `src/app/[locale]/admin/initiatives/**`, `src/components/initiatives/**`, the header's member links, `messages/*.json` (`initiatives` keys), `src/lib/email/**` | in progress | |
| T5 | Club-list leak (privacy H1): code live. Next: a failure signal in the logs (security M1), then the user turns on CAPTCHA in Supabase (dev, then prod), then tau-security checks it live (branch `agent/auth`; old status: Started 19.11) | tau-auth | | | `src/app/api/auth/otp/route.ts`, `src/lib/auth/otp.ts` | in progress | |
| T6 | Is the schedule public? | manager | | The club owners (`docs/OPEN-QUESTIONS.md` #1) | | waiting | |
| T7 | Luma links, venues for 16.12 / 23.12 / 6.1, announcement to members | manager | | The club (`docs/OPEN-QUESTIONS.md` #2) | | waiting | |
| T8 | Reyymark logo | manager | | A logo file from the user | | waiting | |
| T9 | Release: feedback job + shared area 1+2 + Playbook 1.4.1 (merged locally, SQL on prod done) | manager | | | live ace887f 07.12 | done | |
| T10 | What's new entry for the shared area (major), draft for approval | manager | | | approved 07.12, he publishes | done | |
| T11 | 34 short-words proposals, one by one; change nothing without his yes | manager | | | 23 cuts approved, live b0980ed 07.12 | done | |
| T12 | Co-builder "I'm not part of this" button (after release) | tau-builder | [sonnet] | release pushed | | open | |
| T13 | Admin screen for reported projects, picture first (after release) | tau-designer → tau-builder | [sonnet] | release pushed | | open | |
| T14 | Video: member feedback after a meeting + /admin/feedback (seed data only) | tau-video | [sonnet] | | 4 videos (Noga + club), sent by Yonatan 07.12 | done | |
| T15 | Bring in Yair's PRs #5/#6/#7 (security GO, interests SQL run 13.12) | tau-builder + tau-privacy | [sonnet] | his push OK | merged local d40fa71, full check running | in progress | |

## Done before the Playbook

| date | task | commit |
|---|---|---|
| 19.11 | One command for every check (`node tests/run-all.mjs`, ~6 min); the flaky forged-JWT test fixed; a title-comma test. H1 code (no effect until CAPTCHA is on) | `d4a4fb0` |
| 19.11 | Live: new home page (items 3–8), members' next meetup on home (item 5), lectures, workshops, the event page and member pages in the /me look, /me items 9–10 (next above the dial), title flips fixed, round 2 (English line, 44px taps, admin on phones, members rows), and the home-screen icon + launch screens (no card) | `15668ae` |
| 19.11 | Privacy check (tau-privacy, read only): RLS, code, git and guest site clean; 1 high (club-list leak), 2 medium | report in manager notes |
| 18.11 | Personal area: new order, details fold behind an edit button, my attendance moved in, /profile forwards to /me | `4b98d47` |
| 18.11 | Profile photos: any phone photo works (shrunk in the browser) | `a4f60fd` |
| 18.11 | Header tabs get a thin frame (option 1) | `19cf9d2` |
| 18.11 | Colours option 3, home backdrop in /me, tap bar, server moved to Frankfurt | `da44075` |
