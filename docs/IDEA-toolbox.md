# IDEA: ארגז הכלים (Toolbox)

Interview with the user, 04.12. Status: spec. No code yet.

> **Update 04.12 (user):** members add the tools themselves and they go live at once. We only build the place, with no seeded list. Admins (founders + the 'tools' job) can edit or hide any item, and members can report one. The 'Who adds' and 'First content' sections below are replaced by this.

## Problem
Club members hear about useful Claude skills, agents and plugins at meetups, but there's no single place to find good ones, know which are safe and worth it, and learn how to use them.

## What it is
A public area, "ארגז הכלים" (EN "Toolbox"), with its own top-menu item. It holds ready-to-use Claude skills, agents and plugins plus short lessons and tips, grouped by topic.

## Users
- **Everyone (guests):** browse, read, copy, open the source.
- **Signed-in members:** suggest a tool, save to "הכלים שלי", and mark "שימושי".
- **Founders + a new 'tools' admin job:** add, edit and remove items, and review suggestions.

## v1 scope
- A list page with topic filter chips: UI/UX, code review, app review, writing, studying, research, automation, plus room for more.
- Item cards show:
  - name and type (skill / agent / plugin / lesson);
  - why it's useful (1–2 plain lines);
  - level (beginner / intermediate / advanced);
  - an example or screenshot;
  - who recommended it;
  - the "שימושי" count;
  - a "new" tag for 14 days.
- An item page shows:
  - a **copy** button (install command or prompt);
  - a **link to the original source** (we don't host other people's files);
  - the example, the level and the topic.
- Lessons are short how-to pages (text + example), shown in the same list.
- Members:
  - "הציעו כלי" form, which goes to the admin queue;
  - "שמירה" into "הכלים שלי" in האזור שלי;
  - "שימושי" upvote, which can sort by most useful.
- Admin panel in ניהול: items CRUD and the suggestions queue (approve → publish / reject).
- One major what's-new entry at launch. Later items get only the "new" tag.

## First content
An agent researches ~15 strong, well-kept, safe items: official Anthropic skills and popular, maintained community ones, each with source, license and a safety note. The user picks what goes live. **No founder approval needed** (user, 04.12).

## Data (draft; security review before any SQL)
- `tools`: slug, type, topics[], level, title/why he+en, example (text/image), install text, source_url, recommended_by, published.
- `tool_suggestions`: member, link, why, status.
- `tool_saves`: member + tool.
- `tool_votes`: member + tool, one per member.
- A 'tools' value in the admin_job enum.
- Public reads for published items only. Member writes go through RPCs.

## Risks
- **Safety:** tools run on people's own machines. We list only items with a public source, show what they do, and never host files.
- **Upkeep:** links go stale. Show "last checked" and let admins hide broken items.
- **Copyright:** short descriptions in our own words, linked to the source.

## Open questions
- Exact topic list and order.
- Card look and page layout: designer mock-ups A/B/C, with pictures for the user.
- Who besides the founders gets the 'tools' job.

## Build plan
1. Research the first items → user picks.
2. Designer: A/B/C mock-ups as a live artifact → user picks.
3. Security reviews the data plan → migration SQL to the clipboard.
4. Builder (Sonnet) builds on agent/build → run-all → screenshots → user OK → push.
