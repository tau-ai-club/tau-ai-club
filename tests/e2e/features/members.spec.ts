import { test, expect } from "@playwright/test";
import { expectNoOverflow, forProject, shot, signIn, who } from "./helpers";

// A signed-in member's side: home, meetings, lessons, files, members, LinkedIn. Titles: "feature: <name>".
test.beforeEach(async ({ context }) => {
  await signIn(context, "member");
});

test("feature: the home page shows a member the next meeting card", async ({ page }, info) => {
  await page.goto("/");
  const card = page.getByTestId("next-event-card");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText("Zero to Hero 3");
  await expect(page.getByTestId("next-event-placeholder")).toBeHidden();
  await card.locator('a[href$="/events/zero-to-hero-3"]').first().click();
  await expect(page).toHaveURL(/\/events\/zero-to-hero-3$/);
  await shot(page, info, "next-event-card");
});

test("feature: a meeting page (ticket, speakers, previous and next meeting)", async ({ page }, info) => {
  await page.goto("/events/zero-to-hero-3");
  await expect(page.getByTestId("event-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Zero to Hero 3");
  await expect(page.getByTestId("event-ticket")).toBeVisible();
  await expect(page.getByTestId("event-speaker").first()).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole("link", { name: /המפגש הבא/ }).click();
  await expect(page).toHaveURL(/\/events\/entrepreneurship-tech-roee-margalit$/);
  await page.getByRole("link", { name: /המפגש הקודם/ }).click();
  await expect(page).toHaveURL(/\/events\/zero-to-hero-3$/);
  await shot(page, info, "event-page");
});

test("feature: add a meeting to Google Calendar", async ({ page, context }) => {
  await page.goto("/events/zero-to-hero-3");
  const add = page.getByRole("link", { name: /הוסיפו ליומן/ }).first();
  await expect(add).toHaveAttribute("target", "_blank");
  const href = (await add.getAttribute("href")) ?? "";
  expect(href).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  expect(href).toContain("dates=20261216T160000Z%2F20261216T180000Z"); // 18:00-20:00 Israel time
  const [popup] = await Promise.all([context.waitForEvent("page"), add.click()]);
  expect(popup.url()).toContain("calendar.google.com");
});

test("feature: the feedback pop-up after a meeting (score and notes)", async ({ browser }, info) => {
  // A fresh browser profile: the pop-up shows once per device, and the other tests silence it.
  const context = await browser.newContext({ locale: "he-IL", viewport: info.project.use.viewport ?? undefined, isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch });
  await signIn(context, forProject(info, "member", "material"), { popups: true }); // each run answers once
  const page = await context.newPage();
  await page.goto("/");
  const dialog = page.getByTestId("feedback-dialog");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog).toContainText("איך היה המפגש");
  await dialog.getByTestId("score-4").click();
  await dialog.getByTestId("fb-keep").fill("הסדנה המעשית הייתה מעולה");
  await dialog.getByTestId("fb-improve").fill("עוד זמן לשאלות");
  await shot(page, info, "feedback-dialog");
  await dialog.getByTestId("feedback-send").click();
  await expect(dialog.getByTestId("feedback-send")).toBeHidden({ timeout: 10_000 });
  // Answered once: it does not come back on this device.
  await page.reload();
  await page.waitForTimeout(3000);
  await expect(page.getByTestId("feedback-dialog")).toHaveCount(0);
  await context.close();
});

test("feature: lessons hub with the lectures, workshops and photos tabs", async ({ page }, info) => {
  await page.goto("/learn");
  await expect(page.getByTestId("lessons-page")).toBeVisible();
  await expect(page.getByTestId("lecture-card").first()).toBeVisible();
  await page.getByTestId("tab-workshops").click();
  await expect(page.getByTestId("workshop-card").first()).toBeVisible();
  await expect(page.getByTestId("workshop-card").first()).toContainText("Zero to Hero");
  await page.getByTestId("tab-photos").click();
  await expect(page.getByTestId("photos-tab")).toBeVisible();
  await page.getByTestId("tab-lectures").click();
  await expect(page.getByTestId("lecture-card").first()).toBeVisible();
  await expectNoOverflow(page);
  await shot(page, info, "learn");
});

test("feature: open a lecture page from the lessons hub", async ({ page }) => {
  await page.goto("/learn");
  await page.getByTestId("tab-lectures").click();
  await page.getByTestId("lecture-card").first().getByRole("link").first().click();
  await expect(page.getByTestId("lecture-page")).toBeVisible();
  await expect(page.getByTestId("members-content")).toBeVisible();
  await page.getByRole("link", { name: /כל המפגשים/ }).click();
  await expect(page).toHaveURL(/\/learn/);
});

test("feature: a workshop page (prep checklist and original files)", async ({ page }, info) => {
  await page.goto("/workshops/zero-to-hero-2");
  await expect(page.getByTestId("workshop-page")).toBeVisible();
  await expect(page.getByTestId("section-prep")).toBeVisible();
  // The prep list is a read-only checklist (to read, not to tick).
  expect(await page.getByTestId("section-prep").locator('input[type="checkbox"]').count()).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId("section-files")).toBeVisible();
  await expect(page.getByTestId("file-tiles")).toBeVisible();
  await shot(page, info, "workshop");
  await page.getByRole("link", { name: /לפרטים/ }).first().click();
  await expect(page).toHaveURL(/\/events\/zero-to-hero-2$/);
});

test("feature: download a summary PDF from a workshop", async ({ page }) => {
  await page.goto("/workshops/zero-to-hero-2");
  const tile = page.getByTestId("file-download").first();
  await expect(tile).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), tile.click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
});

test("feature: open an interactive lesson and play with it", async ({ page }, info) => {
  await page.goto("/workshops/zero-to-hero-2");
  await page.getByTestId("lesson-open").first().click();
  await expect(page).toHaveURL(/\/lessons\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("lesson-page")).toBeVisible();
  const frame = page.frameLocator('[data-testid="lesson-frame"]');
  await expect(frame.getByRole("heading", { name: "מה זה פרומפט?" })).toBeVisible({ timeout: 15_000 });
  await frame.getByRole("button", { name: "להסביר את ההקשר" }).click();
  await expect(frame.getByText("נכון!")).toBeVisible();
  await shot(page, info, "lesson");
  await page.getByTestId("lesson-back").click();
  await expect(page).toHaveURL(/\/workshops\/zero-to-hero-2$/);
});

test("feature: the members directory (everyone but you) and a member's profile", async ({ page }, info) => {
  const w = await who();
  await page.goto("/members");
  await expect(page.getByTestId("members-directory")).toBeVisible();
  await expect(page.getByTestId("members-grid")).toBeVisible();
  await expect(page.getByRole("link", { name: w.personas.member2.name, exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: w.personas.member.name, exact: true })).toHaveCount(0); // not yourself
  await shot(page, info, "members");
  await page.getByRole("link", { name: w.personas.member2.name, exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/members/${w.ids.member2}$`));
  const profile = page.getByTestId("member-profile");
  await expect(profile).toContainText(w.personas.member2.name);
  await expect(profile).toContainText("מפתחת פרונטאנד");
  await expect(profile.getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", /linkedin\.com\/in\/fake-member2/);
  // Contact details stay hidden unless the person chose to share them.
  await expect(page.getByTestId("member-contact")).toHaveCount(0);
});

test("feature: members tab (13.12): not connected / connected as square cards, marking moves a card, people without a link come last", async ({ page }, info) => {
  await page.goto("/members");
  await expect(page.getByTestId("members-grid")).toBeVisible();
  // List 1 "not connected": new people first, then the rest; then people with no LinkedIn link, profile only, LAST.
  const rows = page.getByTestId("linkedin-row");
  expect(await rows.count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId("grid-tab-todo")).toHaveAttribute("aria-selected", "true");
  await expect(rows.first()).toHaveAttribute("data-new", "true");
  const order = await page.getByTestId("grid-panel-todo").locator('[data-testid="linkedin-row"], [data-testid="shelf-nolink-row"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(order).toContain("shelf-nolink-row");
  expect(order.lastIndexOf("linkedin-row")).toBeLessThan(order.indexOf("shelf-nolink-row")); // every card with a link comes before the first card without one
  await expect(page.getByTestId("shelf-nolink-row").first().getByTestId("linkedin-open")).toHaveCount(0); // no LinkedIn button without a link
  const open = rows.first().getByTestId("linkedin-open");
  await expect(open).toHaveAttribute("href", expect.stringContaining("linkedin.com/in/"));
  await expect(open).toHaveAttribute("target", "_blank");
  // Marking one moves it from "not connected" to "connected" (kept in this browser), and it can be put back.
  const before = Number((await page.getByTestId("grid-count-todo").innerText()).trim());
  const name = await rows.first().getByTestId("shelf-name").innerText();
  await rows.first().getByTestId("linkedin-done").click({ force: true }); // the box is a styled label
  await expect(page.getByTestId("grid-count-todo")).toHaveText(String(before - 1));
  await expect(page.getByTestId("grid-count-done")).toHaveText("1");
  await expect(page.getByTestId("grid-panel-todo")).not.toContainText(name);
  await page.getByTestId("grid-tab-done").click();
  await expect(page.getByTestId("grid-panel-done")).toContainText(name);
  await expect(page.getByTestId("grid-panel-done").getByTestId("shelf-card")).toHaveCount(1);
  await page.reload(); // kept in this browser
  await page.getByTestId("grid-tab-done").click();
  await expect(page.getByTestId("grid-panel-done")).toContainText(name);
  await shot(page, info, "members-connected");
  await page.getByTestId("grid-panel-done").getByTestId("shelf-unmark").first().click(); // put it back
  await expect(page.getByTestId("grid-count-done")).toHaveText("0");
  await page.getByTestId("grid-tab-todo").click();
  await expect(page.getByTestId("grid-panel-todo")).toContainText(name);
});
