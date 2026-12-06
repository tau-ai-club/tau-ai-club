> Moved to tasks/BOARD.md on 06.12.2026.

# Work board

The manager keeps this current. One line per task. An agent only works on a task that's on this
board with its name, and only touches the files listed for it. When a task is merged, it moves
to "Done (last 2 weeks)".

## In progress

| Task | Agent | Files claimed | Branch | Status |
|---|---|---|---|---|
| Build motion + fonts option 1 "דיוק" with option 3's opening film (DECISIONS 23.11): IBM Plex Sans Hebrew via next/font, hero reveal + grid draw-in, cards rise on scroll, border light on hover, home hero canvas film with pause; reduced motion static; next-event card untouched | tau-designer | `src/app/[locale]/layout.tsx`, `src/app/globals.css`, `src/components/home/**` hero/film, card classes in `src/components/{events,site,home}` (visual only); no auth/DB/pAIr/Initiatives | agent/design | Ready to merge 23.11 (run-all green) |
| UI/UX: motion and fonts, ~3 directions as pictures of home and /me (phone + desktop, Hebrew first), current colours; nothing built until the owner picks | tau-designer | `design/motion/**` (design only, no `src/`) | agent/design | Started 23.11 |
| "Initiatives" (יוזמות) tab: 2–3 options as pictures in the /me look, Hebrew RTL, phone + desktop (header tab, list, one initiative, how a club head posts). Choices shown inside: who sees it, what an initiative holds, "I'm in" | tau-designer | `design/initiatives/**` (design only, no `src/`) | agent/design | Started 19.11 |
| Initiatives (יוזמות), build, in 4 parts: **1. database** (migration, RLS, RPCs, db:check), 2. member pages (/initiatives, propose, "אני בפנים", "שלי", header tab), 3. admin tab (queue: approve with the club switch, return with a note, reject), 4. email on the answer (free Gmail SMTP; needs two env vars from the user). tau-security reviews before merge | tau-builder | 1: `supabase/migrations/<new>_initiatives.sql`, `scripts/rls-initiatives.mjs`, `scripts/check-db.mjs` (one line), `src/lib/initiatives.ts`. 2–4 add: `src/app/[locale]/initiatives/**`, `src/app/[locale]/admin/initiatives/**`, `src/components/initiatives/**`, the header's member links, `messages/*.json` (`initiatives` keys), `src/lib/email/**` | agent/build | Started 19.11 (part 1) |
| Club-list leak (privacy H1): code live. Next: a failure signal in the logs (security M1), then the user turns on CAPTCHA in Supabase (dev, then prod), then tau-security checks it live | tau-auth | `src/app/api/auth/otp/route.ts`, `src/lib/auth/otp.ts` | agent/auth | Started 19.11 |

## Waiting for the user

| Task | What we're waiting for |
|---|---|
| Is the schedule public? | The club owners (`docs/OPEN-QUESTIONS.md` #1) |
| Luma links, venues for 16.12 / 23.12 / 6.1, announcement to members | The club (`docs/OPEN-QUESTIONS.md` #2) |
| Reyymark logo | A logo file from the user |

## Done (last 2 weeks)

| Date | Task | Commit |
|---|---|---|
| 19.11 | One command for every check (`node tests/run-all.mjs`, ~6 min); the flaky forged-JWT test fixed; a title-comma test. H1 code (no effect until CAPTCHA is on) | `d4a4fb0` |
| 19.11 | Live: new home page (items 3–8), members' next meetup on home (item 5), lectures, workshops, the event page and member pages in the /me look, /me items 9–10 (next above the dial), title flips fixed, round 2 (English line, 44px taps, admin on phones, members rows), and the home-screen icon + launch screens (no card) | `15668ae` |
| 19.11 | Privacy check (tau-privacy, read only): RLS, code, git and guest site clean; 1 high (club-list leak), 2 medium | report in manager notes |
| 18.11 | Personal area: new order, details fold behind an edit button, my attendance moved in, /profile forwards to /me | `4b98d47` |
| 18.11 | Profile photos: any phone photo works (shrunk in the browser) | `a4f60fd` |
| 18.11 | Header tabs get a thin frame (option 1) | `19cf9d2` |
| 18.11 | Colours option 3, home backdrop in /me, tap bar, server moved to Frankfurt | `da44075` |
