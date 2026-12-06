# IDEA: shared area (initiatives, Toolbox, projects) and new tabs

Status: **approved** (06.12.2026). Build in two parts: (1) header + shared-area hub, (2) projects.

## Problem
Members build things (Skills, agents, projects) and there is no single place to share them. The Toolbox (live 04.12) already takes Skills, agents, plugins and short lessons, and initiatives are a separate tab, but there is no place for "here is a project I built". The header also has too many tabs: at 768px a signed-in admin's header is 70-120px too wide (builder finding 06.12).

## Answers so far (Yonatan, 06.12)
- Skills and agents: keep the Toolbox (it already does this); it moves into a shared area, maybe with a new name ("אזור שיתופי").
- Projects: members post, members see. Live right away, with a report button, like the Toolbox.
- Tabs: Yonatan is thinking of "מפגשים" plus one members' area that holds initiatives, the Toolbox and projects. He asked for a recommended tab setup, with pictures.

## Picked (06.12)
- Layout A, area name "אזור שיתופי", section name "פרויקטים" (DECISIONS 06.12).

## Project details (picked 06.12)
- Card like the mock: name, one line, optional cover picture, tools used, live-site and/or GitHub link, who built it; a project page with a longer description.
- Teammates: whoever posts adds other members as co-builders; each sees it on their profile and can edit it.
- Reactions: one "שימושי" like per member plus a report flag (same as the Toolbox). No comments.

## Still open (not blocking)
- Does a project link to an initiative? (default: no, for now)

## Build plan (after approval)
Tabs first (fixes the 768px header too), then projects (new table + RLS, security review), then a what's-new entry.
