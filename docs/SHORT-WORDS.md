<!-- Playbook file v1.4.0 — change it through playbook-update, not by hand. Owner: manager. -->
# Short words (every screen)

People don't read long sites. One line beats a paragraph. Show, don't explain.

## Two kinds of page
- **App page** (people use it: plan, list, form, settings, dashboard): the short limits below.
- **Info page** (people read it: article, about, guide, landing story): more words are fine. Heading 10, a paragraph 40, a screen 300. Still short paragraphs and a clear heading every few lines. Mark it `"kind": "info"` in `tests/COPY.json`.
Not sure? It's an app page.

## Limits for app pages (checked by `tests/e2e/copy.spec.mjs`, set in `tests/COPY.json`)
| Thing | Limit |
|---|---|
| Heading | 6 words |
| One text block (line, list item, label) | 15 words |
| Button | 1–3 words, verb first ("Start workout") |
| Words on one screen (not counting data) | 60 |
| Error | what happened + what to do, one line |
| Longer explanation | behind "How it works" or an (i), never open by default |

The main button is visible on a phone (390) without scrolling: mark it `data-main-action`. (Needs `<meta name="viewport" content="width=device-width, initial-scale=1">`, or the phone check can't see it.)

## Screens that already exist
The rule is for building. Text that is already live is never cut without Yonatan's yes:
1. Existing screens go into `tests/COPY.json` with `"mode": "report"`: problems are listed, the check does not fail.
2. The design-checker shows each screen **before / after** (phone screenshots side by side, with the word counts) on one page.
3. Yonatan approves per screen. Only then the text changes, and that screen drops `"mode": "report"`.
New screens are checked from day one.

## Marks
- `data-copy="data"` on user data (lists, tables, names, numbers): not counted.
- `data-copy="long"` on text Yonatan approved as long (help, terms): not counted. Each one is a line in `docs/DECISIONS.md`.
- A landing page may get a higher `screenWords` in `tests/COPY.json`, also a DECISIONS line.

## Cut these
"successfully", "please", "click here", "simply / easy / just", "welcome to", a line that repeats its heading, a sentence that explains what the screen already shows.

## Before / after
- "This page shows the personalized plan we created for you based on your goals…" → "This week · 4 workouts"
- "Click here to get started with today's workout" → "Start workout"
- "Error: we were unable to save your changes at this time." → "Not saved. Check your internet and try again."
