import { open } from "./probe-lib.mjs";
const { page, who, close, url } = await open("founder", { width: 390 });
const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// Lists the pages that scroll sideways on a phone (needs the feature server running).
const paths = ["/", "/me", "/members", "/learn", "/initiatives", "/initiatives/new", "/whats-new", "/toolbox", "/toolbox/new", `/events/zero-to-hero-3`, "/workshops/zero-to-hero-2", "/lectures/entrepreneurship-tech-or-maccabi", "/admin", "/admin/overview", "/admin/tasks", "/admin/tasks/new", "/admin/checklist", "/admin/attendance", "/admin/photos", "/admin/feedback", "/admin/events", `/admin/events/${who.event}`, "/admin/events/new", "/admin/venues", "/admin/speaker-profiles", "/admin/members", "/admin/content", `/admin/content/${who.event}`, "/admin/pair", `/admin/pair/${who.event}`, "/admin/pair/matrix", "/admin/initiatives", "/admin/toolbox", "/admin/whats-new"];
for (const p of paths) { await page.goto(url(p)); await page.waitForTimeout(900); const o = await over(); if (o > 1) console.log("OVERFLOW", o, p); }
console.log("scanned", paths.length);
await close();
