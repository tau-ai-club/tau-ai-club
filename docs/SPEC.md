<!-- Playbook template v1.0.0, created by playbook-adopt 06.12.2026 from docs/PLAN.md and docs/DECISIONS.md. Yours: the Playbook never overwrites it. -->
# Spec: TAU AI Club site (tauaiclub.com)

The full plan is `docs/PLAN.md`. Approved behaviour is `docs/DECISIONS.md` (it wins over this file). Every feature with its click path: `tests/FEATURES.md`.

## Problem
The TAU AI Club (Tel Aviv University, cohort 02, 2026–27) needs one place for its season: the meetups, the lectures and workshops, the members and their attendance. Today that's spread over Luma, WhatsApp, Drive and Google Forms.

## Users
- Guests (anyone): the public home page, the meetup pages, the Toolbox list. Hebrew first, English at /en. Mostly phones.
- Members (on the club list, sign in with an email code): /me, members, lectures, workshops, photos, feedback, Toolbox, initiatives.
- Admins (founders + people with an admin job: material, pair, attendance, photos, tools): ניהול.

## Success number
To decide (OPEN-QUESTIONS): for example, the share of members who sign in at least once a month.

## Requirements
Each feature and its "done when" lives in `tests/FEATURES.md` (one click-through test per line). Rules that always hold:

| id | Requirement | Done when |
|---|---|---|
| R1 | No AI and no paid API anywhere on the site | No model key or paid API in env vars or code |
| R2 | RLS on every table; guests read only published content | `pnpm db:check` passes |
| R3 | Speaker contact data and Luma data never reach public pages | The leak specs in tests/m2 and m3 pass |
| R4 | Hebrew (RTL, default) and English, same keys | Both locales render every page |
| R5 | Times are always Israel time | The clock tests pass |

## Later (cut to fit)
| Item | What not having it costs |
|---|---|
| Replacing Luma (check-in on the site) | Admins still export the Luma CSV after each meetup |
| In-app problem reports | Members report bugs on WhatsApp |

## Not sure yet
Open items live in `docs/OPEN-QUESTIONS.md`.
