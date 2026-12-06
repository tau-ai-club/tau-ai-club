# IDEA: shared area (initiatives, Toolbox, projects) and new tabs

Status: interview in progress (06.12.2026). No code until the tab layout is picked and this file says "approved".

## Problem
Members build things (Skills, agents, projects) and there is no single place to share them. The Toolbox (live 04.12) already takes Skills, agents, plugins and short lessons, and initiatives are a separate tab, but there is no place for "here is a project I built". The header also has too many tabs: at 768px a signed-in admin's header is 70-120px too wide (builder finding 06.12).

## Answers so far (Yonatan, 06.12)
- Skills and agents: keep the Toolbox (it already does this); it moves into a shared area, maybe with a new name ("אזור שיתופי").
- Projects: members post, members see. Live right away, with a report button, like the Toolbox.
- Tabs: Yonatan is thinking of "מפגשים" plus one members' area that holds initiatives, the Toolbox and projects. He asked for a recommended tab setup, with pictures.

## Picked (06.12)
- Layout A, area name "אזור שיתופי", section name "פרויקטים" (DECISIONS 06.12).

## Open questions (next interview round)
3. What a project card holds (name, one line, picture or video, link to the live site or GitHub, who built it, tools used?).
4. Can several members be on one project? Does a project link to an initiative?
5. Comments or "useful" likes on projects, or just view?
6. Where the members' directory ("חברים") goes.

## Build plan (after approval)
Tabs first (fixes the 768px header too), then projects (new table + RLS, security review), then a what's-new entry.
