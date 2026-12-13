# TAU AI Club site: every feature, how to click it, and its test

One row per feature. **Use**: ★★★ most used (every member or admin, every week), ★★ regular, ★ occasional.
**Test**: the click-through test titled `feature: <name>` (all in `tests/e2e/features/`, run with
`node tests/run-all.mjs --only=features`, desktop 1440 and phone 390). **Existing** points at tests that already cover the
feature in another way, so they are not repeated.

How the tests run: a production build with the members area on, against a local backend
(`tests/support/feature-db.mjs`: the repo's real migrations on PGlite, so row-level security runs for real, plus a small
Supabase-shaped API for auth and storage) with fake people (`tests/support/feature-seed.mjs`, all `@example.test`). The
site's clock is pinned to 8 Dec 2026, 12:00 Israel time (between the 2 Dec meeting and Zero to Hero 3 on 16 Dec).
Nothing talks to a real Supabase project, Luma or Google.

Seeded people: **member** (the usual signed-in member), **member2**, **founder** (+ founder2), **owner** (site owner),
**pair** and **material** (job holders), **editor** (admin role, no job: has an unseen "what's new" pop-up), **outsider**
(signed in, not on the club list).

---

## 1. Public (no sign-in)

| ID | Feature | Click path | What you should see | Use | Test |
|---|---|---|---|---|---|
| P01 | Home page | open `/` | headline "בונים עם AI, ביחד.", about block, the season's speakers, the founders, partners; no schedule card (members only) | ★★★ | `feature: home page for a guest (hero, about, speakers, founders, partners)` · existing: `tests/e2e/home.spec.ts` (members area off) |
| P02 | Language switch | header "English" / "עברית" | page flips to `/en` (LTR, English copy) and back (RTL, Hebrew) | ★★★ | `feature: switch the language Hebrew <-> English` |
| P03 | Season speakers link to LinkedIn | home → a speaker's LinkedIn icon | opens the speaker's LinkedIn in a new tab | ★★ | `feature: season speakers link out to LinkedIn` |
| P04 | Members-only pages send a guest to log in | open `/me`, `/members`, `/learn`, `/initiatives`, `/whats-new`, an event page or `/admin` | redirected to `/login?next=…` with the email form | ★★★ | `feature: a guest who opens a members page is sent to log in and comes back after` |
| P05 | Log in with an email code | `/login` → email → "שלחו לי קוד" → 6-digit code → "כניסה" | lands in `/me` ("שלום, <name>") | ★★★ | `feature: log in with an email code, then land in the personal area` · existing: `tests/m2/otp-login.spec.ts` (guards, fake backend) |
| P06 | Wrong code refused | same, wrong code | stays on the code form with an error | ★★ | `feature: a wrong log-in code is refused with a message` |
| P07 | Members-only door | signed in with an address not on the list → any member page | `/members-only`: "המועדון סגור לחברים בלבד" | ★★ | `feature: someone signed in but not on the club list gets the members-only door` |
| P08 | Not-found page | open an address that does not exist | 404 page with a link home | ★ | `feature: an unknown address shows the not-found page` |
| P09 | Toolbox library (public) | header "ארגז הכלים" → search, topic tiles | cards of tools; search filters; a topic tile opens that topic | ★★ | `feature: browse the toolbox (search and topic tiles)` · existing: `tests/m3/toolbox.spec.ts` |
| P10 | Toolbox item page | open a tool | three steps: copy, paste, try; source link with its real host; "not yet reviewed" note | ★★ | `feature: open a toolbox item (copy, paste, try, and where it comes from)` |
| P11 | Speaker consent form (single-use link) | admin makes a speaker link (A18) → the speaker opens `/speaker/<token>` | consent form; after sending, the link no longer works | ★ | `feature: a speaker opens the private link, consents, and the admin sees it` |
| P12 | Members area off ("coming soon") | open a members route while the area is switched off | calm "coming soon" page, nothing about members | ★ | existing: `tests/e2e/auth-off.spec.ts` |
| P13 | Shared area hub (public) | header "אזור שיתופי" | cards for projects (soon), Toolbox (latest titles), initiatives; the sub-tab bar; a guest sees only this one header tab; a members-only tab leads to log-in | ★★★ | `feature: shared area hub (a guest sees the cards and one header tab)` |

## 2. Members

| ID | Feature | Click path | What you should see | Use | Test |
|---|---|---|---|---|---|
| M01 | Next-meeting card on home | signed in → `/` | card with the next meeting (title, date, speaker, add to calendar); no placeholder | ★★★ | `feature: the home page shows a member the next meeting card` · existing: `tests/m3/member-next-focus.spec.ts` |
| M02 | Meeting page | card title → event page | ticket with date and place, speakers, "previous / next meeting" links | ★★★ | `feature: a meeting page (ticket, speakers, previous and next meeting)` |
| M03 | Add a meeting to Google Calendar | event page → "הוסיפו ליומן" | Google Calendar link with the right 18:00–20:00 Israel time, opens in a new tab | ★★★ | `feature: add a meeting to Google Calendar` |
| M04 | Feedback pop-up after a meeting | a day after a meeting you haven't rated → any page | "איך היה המפגש?": score 1–5, two notes, send; never comes back on this device | ★★ | `feature: the feedback pop-up after a meeting (score and notes)` · existing: `tests/m3/feedback-photos.spec.ts` |
| M05 | Lessons hub | header "מפגשים" | tabs lectures / workshops / photos; cards per meeting | ★★★ | `feature: lessons hub with the lectures, workshops and photos tabs` · existing: `tests/m3/lessons.spec.ts` |
| M06 | Lecture page | hub → a lecture | the lecture with its speaker and members' summary | ★★ | `feature: open a lecture page from the lessons hub` |
| M07 | Workshop page | hub → a workshop | prep list, original files | ★★★ | `feature: a workshop page (prep checklist and original files)` |
| M08 | Download a summary PDF | workshop → a PDF tile | the PDF downloads | ★★★ | `feature: download a summary PDF from a workshop` · existing: `tests/m3/file-tiles.spec.ts` |
| M09 | Interactive lesson | workshop → the lesson tile | page with the lesson in a sandboxed frame; the quiz works; back link | ★★ | `feature: open an interactive lesson and play with it` · existing: `tests/m3/lessons.spec.ts` |
| M10 | Members directory and profile | header "חברים" → a name | everyone except you; a profile with bio and LinkedIn; contact only if shared | ★★★ | `feature: the members directory (everyone but you) and a member's profile` · existing: `tests/m3/members-directory.spec.ts` |
| M11 | Members tab: connect on LinkedIn | header "אזור שיתופי" → "חברים" → new people first, mark one | square cards, 3 per row; marking moves the person from "לא מחוברים" to "מחוברים" (kept in this browser) and it can be put back; people without a LinkedIn link come last | ★★ | `feature: members tab (13.12): not connected / connected as square cards, marking moves a card, people without a link come last` |
| M12 | Initiatives list | header "יוזמות" → filters | club vs members' initiatives; "mine" shows my proposals | ★★ | `feature: initiatives list with its filters (all, club, members', mine)` |
| M13 | Join / leave an initiative | initiative page → "אני בפנים" | I'm in; everyone sees who is in, by name; leave works | ★★ | `feature: join an initiative, see who is in, and leave` |
| M14 | Propose an initiative | "הצעת יוזמה" → form → send | waits for an admin; shows under "mine" with the sent note | ★★ | `feature: propose an initiative (waits for an admin, shows under Mine)` |
| M15 | Edit, resend or withdraw a proposal | mine → a returned proposal → edit; a waiting one → cancel | note from the admin shown; resend works; withdraw removes it | ★ | `feature: a proposal sent back with a note can be edited and sent again; a waiting one can be withdrawn` |
| M16 | What's new | pop-up on the first page after a new update; `/whats-new` | pop-up once; the page lists updates, new ones marked | ★★ | `feature: what's new (the pop-up once, then the list)` · existing: `tests/m3/whats-new.spec.ts` |
| M17 | Meeting photos | hub → "תמונות" tab | a chip per meeting with photos; thumbnails load | ★★ | `feature: meeting photos tab (a member sees the photos)` |
| M18 | Add a tool to the toolbox | toolbox → "הוסיפו כלי" → form → publish | goes live at once, shown with the adder's name | ★★ | `feature: add a tool to the toolbox (a member)` |
| M19 | Edit my own tool | my tool → "עריכה" | form saves; someone else gets a 404 on the edit address | ★ | `feature: edit my own toolbox item (and others can't)` |
| M20 | Upvote, save, report a tool | tool page buttons | count goes up and down; saved; report box sends | ★★ | `feature: upvote, save and report a toolbox item` |
| M21 | pAIr: my conversation partner | `/me` → the game card | partner's name and bio, a conversation starter; "הפגישה התקיימה" confirms, undo takes it back | ★★ | `feature: pAIr, the member's conversation partner (confirm the meeting and undo)` · existing: `tests/m3/pair.spec.ts` |
| M22 | Shared area navigation | header "מפגשים" + "אזור שיתופי" → sub-tabs סקירה · פרויקטים · ארגז הכלים · יוזמות · חברים | two header tabs; each sub-tab opens its section with the bar on top and itself marked; old addresses (/toolbox, /initiatives, /members) still work | ★★★ | `feature: shared area (a member: two header tabs, sub-tabs, old links still work)` |
| M23 | No sideways scroll | any page at 360, 390, 768, 1024, 1440 px, he and en | the page never scrolls sideways, for a guest, a member and an admin (the 768px header overflow is closed) | ★★ | `feature: no sideways scroll at any width (guest / member / founder)` |
| M24 | Projects: browse | shared area → "פרויקטים" → a card → its page | cards with cover or pixel placeholder, name, one line, tools, GitHub and live links, who built it, like count; a page with the longer text and builders; "שלי" filter; no email anywhere | ★★★ | `feature: browse projects (a card, then its page)` |
| M25 | Projects: add and co-build | "הוסיפו פרויקט" → form (cover, tools, links, co-builders) → publish | a bad link is refused with a message; it goes live at once with a banner; tags tidied; a co-builder can edit; others get no edit button and a 404 | ★★★ | `feature: add a project with a cover and a co-builder, who can then edit it` |
| M26 | Projects: like and report | project page → "שימושי" / flag | one like each (press again takes it back); a report needs a reason | ★★ | `feature: like a project once, report it, and a builder can hide it` |
| M27 | Projects are members only | guest or non-member opens /projects | log-in redirect / members-only door, nothing of the project shown | ★★ | `feature: projects are for members only (a guest and someone off the club list are turned away)` · database: `pnpm db:check` (projects) |
| M28 | Shelves scroll sideways | `/shared` → a shelf → its arrows, or the keyboard | the shelf moves with "הבא / הקודם", can be focused with Tab, and works with reduced motion; the page itself never scrolls sideways | ★★ | `feature: a shelf scrolls sideways with its arrows and by keyboard (reduced motion too)` |

## 3. My personal area (`/me`)

| ID | Feature | Click path | What you should see | Use | Test |
|---|---|---|---|---|---|
| E01 | Personal area | header "האזור שלי" | greeting, season timeline, upcoming meetings, my attendance, my tools; "view as members see it" link | ★★★ | `feature: the personal area at a glance (hello, season timeline, upcoming meetings)` |
| E02 | Edit my profile | "עריכת הפרופיל שלי" → bio, degree → save | "הפרופיל נשמר."; the public profile shows it | ★★★ | `feature: edit my profile (bio, degree, links)` |
| E03 | Share contact details | edit → phone/email + share toggles → save | other members see them only while shared | ★ | `feature: share a phone number and email with the club (and hide them again)` |
| E04 | Extra email for matching Luma guests | edit → add email → remove | listed, then gone | ★ | `feature: add and remove another email address for matching Luma guests` |
| E05 | My attendance | `/me` → "הנוכחות שלי" | the meetings I came to, from the Luma check-in | ★★ | `feature: my attendance (which meetings I came to)` |
| E06 | Calendar feeds | `/me` → season / meeting calendar links | a calendar file with the meetings (members only; a guest gets nothing) | ★★ | `feature: calendar feeds (one meeting and the whole season)` · existing: `tests/e2e/calendar-feed.spec.ts` |
| E07 | First-login welcome | first sign-in → `/welcome` | welcome page with a way into `/me` | ★ | `feature: the first-login welcome page` |
| E08 | Sign out | "יציאה" | signed out; `/me` asks to log in again | ★★ | `feature: sign out` |
| E09 | Profile photo | edit → choose a picture → upload; remove | "התמונה עודכנה."; remove works | ★★ | `feature: upload a profile photo` |
| E10 | "New on LinkedIn" card | `/me` → card with new people → "להתחבר" / "לא עכשיו" | links to the directory; "not now" hides it on this device | ★★ | `feature: the new-on-LinkedIn card on the personal area` |
| E11 | Meeting games card before a round is published | `/me` → the games card for someone with no conversation yet | a dashed "coming soon" card: title and short text, no button, no link | ★ | `feature: the meeting games card before a conversation is published (teaser, nothing to click)` |

## 4. Admin and founders (management area)

Who may open which page is a separate check: `tests/m3/admin-access.spec.ts` and `tests/db/…` (roles, jobs, owner read-only).
The tests below sign in as a **founder**.

| ID | Feature | Click path | What you should see | Use | Test |
|---|---|---|---|---|---|
| A01 | Management home | header "ניהול" | setup list, my tasks, next meeting, attendance, initiatives waiting, photos | ★★★ | `feature: admin home (setup list, my tasks, next lecture, attendance, initiatives, photos)` · existing: `tests/m3/manage-home.spec.ts` |
| A02 | Edit a meeting | events → "עריכה" → change text → "שמירה" | "נשמר."; the change is there on reload | ★★★ | `feature: edit a meeting (events list, then the edit form)` |
| A03 | Create a meeting | events → new → fill → create | opens the new draft; listed under events | ★★ | `feature: create a new meeting as a draft` · existing: `tests/m2/flyer.spec.ts` (fill from a flyer or Luma link) |
| A04 | Venues | venues → add → open the drawer → remove | listed, then gone | ★ | `feature: venues (add, save, remove)` |
| A05 | Speaker profiles | speakers → add | the speaker is listed | ★ | `feature: speaker profiles (add a speaker)` |
| A06 | Club members | members → add by name and email → remove | row appears with the email; removing works | ★★★ | `feature: manage club members (add by name and email, then remove)` |
| A07 | Import members from a CSV | members → "ייבוא מ-CSV" → file | the new members are listed | ★ | `feature: import club members from a CSV file` |
| A08 | Attendance from a Luma CSV | meeting → "נוכחות מ-Luma" → file → preview → save | counts (checked in, guests) then saved; the season table shows it | ★★★ | `feature: import attendance from a Luma CSV (preview, then save) and see it in the season table` · existing: `tests/m3/luma-matching.spec.ts`, `luma-pdf.spec.ts`, `attendance-phases.spec.ts` |
| A09 | Attendance table and CSV export | attendance → the grid → export | grid of members × meetings; the CSV downloads | ★★ | `feature: attendance export (the season as a CSV)` |
| A10 | One member's attendance | attendance → a name | rate and history | ★ | `feature: one member's attendance history` |
| A11 | Content and files: PDF | content → a meeting → choose file → title → upload; hide / show / delete | listed as shown; hide marks it hidden; delete removes | ★★★ | `feature: content and files (upload a PDF, hide it, show it, delete it)` · existing: `tests/m3/content-files-only.spec.ts`, `direct-upload.spec.ts` |
| A12 | Content and files: interactive lesson | same, with an `.html` lesson | listed as an interactive lesson with an "open" link | ★★ | `feature: upload an HTML lesson and open it as a member` |
| A13 | pAIr: build and publish a round | pAIr → a meeting → open → tick who comes → save → create → publish | conversations listed; publish locks them | ★★ | `feature: pAIr (open a round for a meeting, pick who comes, make conversations, publish)` · existing: `tests/m3/pair.spec.ts` |
| A14 | pAIr: who met whom | pAIr → "מי פגש את מי" | the matrix and each person's not-met list | ★ | `feature: pAIr 'who met whom' matrix` |
| A15 | Review initiatives | initiatives → approve (with the club switch) / return with a note | member sees the answer | ★★ | `feature: review an initiative (approve it with the club switch; send another back with a note)` |
| A16 | Toolbox admin | admin toolbox → hide / bring back an item | the item shows as hidden, then back | ★ | `feature: toolbox admin (hide an item and bring it back)` |
| A17 | Meeting photos admin | photos → album link, upload, remove | photo listed, then gone | ★★ | `feature: meeting photos admin (set the album link, upload a photo, remove it)` |
| A18 | Speaker contact link | meeting edit → "יצירת קישור" | a single-use link for the speaker | ★ | `feature: a speaker opens the private link, consents, and the admin sees it` (same test as P11) |
| A19 | Feedback results | admin → "משוב על מפגשים" | average, spread and the notes per meeting (no names) | ★★ | `feature: feedback results (anonymous scores and notes per meeting)` |
| A20 | Write what's new | admin → what's new → write → draft; delete | the entry is listed, then gone | ★ | `feature: write what's new (save as a draft, then delete it)` |
| A21 | Pre-session checklist | admin → "צ׳קליסט מפגש" | the steps for the session; mark one "not needed" and undo | ★★ | `feature: the pre-session checklist (mark a step "not needed", then undo)` · existing: `tests/m3/checklist.spec.ts` |
| A22 | Founders' board | admin → tasks → new → move → comment → delete | task on the board, moves columns, comment shown | ★★★ | `feature: founders' board (create a task, move it, comment, delete it)` · existing: `tests/m3/founders-tasks.spec.ts`, `founders-board.spec.ts` |
| A23 | Tracking overview | admin → "מעקב" | what needs attention, next meeting, members, attendance per meeting | ★★ | `feature: tracking overview (what needs attention, next meeting, members, attendance per meeting)` |
| A24 | Roles and jobs | job holders see only their area; the owner reads the board but can't change it | other pages are 404 | ★★ | existing: `tests/m3/admin-access.spec.ts`, `tests/db/launch-rls.qa.mjs` (`pnpm db:check`) |
| A25 | Feedback job | a member with the "feedback" job → admin | the admin home sends them to the anonymous results (no names, no emails); every other admin page is a 404; founders still see the results; someone off the club list sees nothing | ★★ | `feature: feedback job (sees the results, anonymous, with the feedback tab in the menu)` · `feature: feedback job (nothing else in admin opens)` · `feature: founders still see the feedback results` · `feature: feedback results are not shown to someone not on the club list` |

## 5. Not click-tested here (and why)

| What | Why | Where it is checked |
|---|---|---|
| Fill a meeting from a Luma link or a flyer picture (OCR) | needs the internet / OCR engine | `tests/m2/flyer.spec.ts`, `flyer-ocr.spec.ts`, `luma-pdf.spec.ts` |
| Real email sending, real Google or Supabase sign-in | no real project here | `scripts/smoke-auth.mjs` (manual) |
| The live site (tauaiclub.com) | never touched from tests | — |
