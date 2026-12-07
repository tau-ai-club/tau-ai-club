// Playbook file v1.4.1, adapted for TAU AI Club (the project keeps its own copy). Owner: tester.
// Fails when a screen has too many words (limits in tests/COPY.json). Runs on the feature server (tests/support/features-server.mjs:
// fake people, seed data) through tests/playwright.copy.config.ts, phone 390 + desktop, Hebrew pages. Text on live screens is never
// cut without a yes: a screen that is too wordy is "knownFail" in COPY.json (test.fail) and points at its proposal.
// Skipped on the page: data-copy="data" (user data), data-copy="long" (approved long text) and data-copy="chrome" (site header and footer, decided 07.12). Words = split on whitespace; a word
// needs a letter, so "12", "₪", "—" don't count. Phone project: [data-main-action] must be in the first screen.
// COPY_REPORT=1: print every problem, fail nothing (used to build the known-failure list).
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { signIn, who } from "./features/helpers";
const cfg = JSON.parse(readFileSync("tests/COPY.json", "utf8"));
const base = { headingWords: 6, blockWords: 15, buttonWords: 3, screenWords: 60, ...cfg.limits }; // app screens
const info = { headingWords: 10, blockWords: 40, buttonWords: 3, screenWords: 300, ...cfg.infoLimits }; // kind: "info" pages

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (r) => (/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(r.request().url()) || r.request().url().startsWith("data:") ? r.continue() : r.abort()));
});

// Runs inside the page. Returns the problems found, each already a readable line.
function scan({ limits }) {
  const SKIP = '[data-copy="data"],[data-copy="long"],[data-copy="chrome"],script,style,noscript,template';
  const visible = (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && el.getClientRects().length > 0;
  const words = (s) => s.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const textOf = (root) => { // visible text under root, minus skipped parts
    if (root.closest(SKIP) || !visible(root)) return "";
    const out = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out.push(c.nodeValue);
        else if (c.nodeType === 1 && !c.matches(SKIP) && visible(c)) {
          if (c.matches("input[type=submit],input[type=button]")) out.push(c.value);
          else walk(c);
        }
      }
    };
    walk(root);
    return out.join(" ").replace(/\s+/g, " ").trim();
  };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : "");
  const problems = [];
  const check = (selector, kind, limit) => {
    for (const el of document.querySelectorAll(selector)) {
      const t = el.matches("input[type=submit]") ? (visible(el) && !el.closest(SKIP) ? el.value : "") : textOf(el);
      const n = words(t).length;
      if (n > limit) problems.push(`${kind} too long: <${name(el)}> has ${n} words, limit ${limit}: "${t.slice(0, 80)}${t.length > 80 ? "…" : ""}"`);
    }
  };
  check("h1,h2,h3", "heading", limits.headingWords);
  check('p,li,label,small,figcaption,[role="alert"],[role="status"]', "text block", limits.blockWords);
  check('button,[role="button"],input[type="submit"]', "button", limits.buttonWords);
  const total = words(textOf(document.body)).length;
  if (total > limits.screenWords) problems.push(`screen too wordy: ${total} visible words, limit ${limits.screenWords}`);
  const main = document.querySelector("[data-main-action]");
  let mainBox = null;
  if (main && visible(main)) { const r = main.getBoundingClientRect(); mainBox = { top: r.top, left: r.left, bottom: r.bottom, right: r.right, w: innerWidth, h: innerHeight, name: name(main) }; }
  return { problems, mainBox };
}

const REPORT = !!process.env.COPY_REPORT;
const skip = new Set(cfg.skip || []);
for (const route of cfg.routes.filter((r) => !skip.has(r.path))) {
  test(`copy: ${route.path}`, async ({ page, context }, testInfo) => {
    if (route.knownFail && !REPORT && (route.knownFailOn || ["desktop", "mobile"]).includes(testInfo.project.name)) {
      test.fail(true, `known: ${route.knownFail}`); // wordy live screen; the cut waits for Yonatan's yes
    }
    const w = await who();
    const path = route.path
      .replace("{event}", w.event).replace("{tool}", w.toolSlug).replace(/\{project\}/g, w.projectSlug).replace("{member}", w.ids.member)
      .replace("{initiative}", w.initiatives.memberInit).replace("{lecture}", "entrepreneurship-tech-or-maccabi").replace("{workshop}", "zero-to-hero-2");
    const as = route.as || "member";
    if (as !== "guest") await signIn(context, as); // helpers.signIn also silences the feedback pop-up
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const limits = { ...(route.kind === "info" ? info : base), ...route.limits };
    const { problems, mainBox: b } = await page.evaluate(scan, { limits });
    if (testInfo.project.name === "mobile" && route.kind !== "info" && b && (b.top < 0 || b.left < 0 || b.bottom > b.h || b.right > b.w)) {
      problems.push(`main action <${b.name}> [data-main-action] is not fully in the first phone screen (bottom ${Math.round(b.bottom)}px, screen height ${b.h}px)`);
    }
    if (REPORT) { // list only, never fail
      if (problems.length) console.log(`COPYREPORT|${testInfo.project.name}|${route.path}|${problems.join(" || ")}`);
      return;
    }
    expect(problems.length, `Too many words on ${route.path}:\n  - ${problems.join("\n  - ")}\n`).toBe(0);
  });
}
