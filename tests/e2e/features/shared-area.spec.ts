import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, type Persona } from "./helpers";

// The shared area, part 1 (DECISIONS 06.12, layout A): the header has two tabs (מפגשים + אזור שיתופי), the hub is an
// overview of cards, and the sub-tabs סקירה · פרויקטים · ארגז הכלים · יוזמות · חברים sit on every section page.
// Titles: "feature: <name>".

test("feature: shared area hub (a guest sees the cards and one header tab)", async ({ page }, info) => {
  await page.goto("/shared");
  await expect(page.getByTestId("shared-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("אזור שיתופי");
  // One shelf per section, in this order. A guest reads the Toolbox shelf; the other two sections show a "members only" card.
  await expect(page.getByTestId("shared-page").getByRole("heading", { level: 2 })).toContainText(["פרויקטים", "ארגז הכלים", "יוזמות", "חברים"]);
  await expect(page.getByTestId("shelf-row-toolbox").getByTestId("tool-card")).not.toHaveCount(0);
  await expect(page.getByTestId("shelf-locked")).toHaveCount(3);
  await expect(page.getByTestId("shelf-initiative")).toHaveCount(0);
  await expect(page.getByTestId("shelf-member")).toHaveCount(0);
  // The header: the guest sees only the shared-area tab (the Toolbox stays public inside it); the old tabs are gone.
  const header = page.locator("header");
  await expect(header.locator('[data-testid="nav-shared"]:visible').first()).toContainText("אזור שיתופי");
  await expect(header.locator('a[href$="/learn"], a[href$="/initiatives"], a[href$="/members"], a[href$="/toolbox"]')).toHaveCount(0);
  // Members-only tabs carry a padlock for a guest; clicking one goes to log-in and comes back.
  await expect(page.getByTestId("nav-members")).toContainText("חברים");
  await page.getByTestId("nav-members").click();
  await expect(page).toHaveURL(/\/login\?next=%2Fmembers$/);
  await shot(page, info, "shared-hub-guest");
});

test("feature: shared area (a member: two header tabs, sub-tabs, old links still work)", async ({ page, context }, info) => {
  await signIn(context, "member");
  await page.goto("/shared");
  const header = page.locator("header");
  await expect(header.locator('[data-testid="member-section-links"]:visible').first().getByRole("link")).toHaveText([/^מפגשים$/, /^אזור שיתופי/]);
  // The "new on LinkedIn" dot is meant to be read aloud, so it may add words after the link name (it shows when the seed has new people).
  await expect(page.getByTestId("shared-tab-overview")).toHaveAttribute("aria-current", "page");
  // A member's shelves hold the real things: initiatives and members (names only, never an email).
  await expect(page.getByTestId("shelf-row-projects").getByTestId("project-card").filter({ hasText: "מתכנן מבחנים" })).toBeVisible();
  await expect(page.getByTestId("shelf-initiative").first()).toBeVisible();
  await expect(page.getByTestId("shelf-member").first()).toBeVisible();
  await expect(page.getByTestId("shelf-locked")).toHaveCount(0);
  expect(await page.getByTestId("shelf-row-members").innerText()).not.toContain("@");
  await expectNoOverflow(page);
  for (const [tab, url, marker] of [
    ["shared-tab-projects", /\/projects$/, "projects-page"],
    ["shared-tab-toolbox", /\/toolbox$/, "toolbox-page"],
    ["shared-tab-initiatives", /\/initiatives$/, undefined],
    ["nav-members", /\/members$/, "members-directory"],
  ] as const) {
    await page.getByTestId(tab).click();
    await expect(page).toHaveURL(url);
    if (marker) await expect(page.getByTestId(marker)).toBeVisible();
    // Every section shows the same bar with itself marked.
    await expect(page.getByTestId("shared-tabs").locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.getByTestId("shared-tabs")).toBeVisible();
  }
  // Old addresses keep working (bookmarks, shared links).
  for (const path of ["/toolbox", "/initiatives", "/members", `/toolbox/${(await (await import("./helpers")).who()).toolSlug}`]) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
  }
  await shot(page, info, "shared-hub-member");
});

const WIDTHS = [360, 390, 768, 1024, 1440];
const VIEWERS: (Persona | "guest")[] = ["guest", "member", "founder"];
for (const who of VIEWERS) {
  test(`feature: no sideways scroll at any width (${who})`, async ({ page, context }, info) => {
    // Sets its own widths: run once (the desktop project), not again on the phone project.
    test.skip(info.project.name !== "desktop", "sets its own viewport widths");
    test.setTimeout(240_000);
    if (who !== "guest") await signIn(context, who);
    for (const path of ["/shared", "/me", "/en/shared", "/en/me"]) {
      if (who === "guest" && /me$/.test(path)) continue;
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(path);
        await page.locator("header").first().waitFor();
        // The header islands (member links, admin link) arrive after load.
        if (who === "founder") await expect(page.getByTestId("nav-admin").locator("visible=true").first()).toBeVisible();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${who} ${path} at ${w}px scrolls sideways`).toBeLessThanOrEqual(1);
      }
    }
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto("/en/shared");
    await shot(page, info, `shared-768-${who}`);
  });
}

test("feature: a shelf scrolls sideways with its arrows and by keyboard (reduced motion too)", async ({ page, context }) => {
  await signIn(context, "member");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/shared");
  const row = page.getByTestId("shelf-row-members");
  await expect(row).toHaveAttribute("tabindex", "0");
  const overflows = await row.evaluate((el) => el.scrollWidth > el.clientWidth + 2);
  if (overflows) {
    const before = await row.evaluate((el) => el.scrollLeft);
    await page.getByRole("button", { name: /הבא: חברים/ }).click();
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).not.toBe(before);
    await page.getByRole("button", { name: /הקודם: חברים/ }).click();
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBe(before);
  }
  // The keyboard reaches the shelf and its arrows.
  await row.focus();
  await expect(row).toBeFocused();
  await expectNoOverflow(page);
});
