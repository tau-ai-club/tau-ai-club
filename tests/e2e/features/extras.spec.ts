import { test, expect } from "@playwright/test";
import { forProject, shot, signIn, who } from "./helpers";

// The rest of the features: what's new for a member, meeting photos, the LinkedIn card, CSV imports and exports,
// HTML lessons, and the speaker's private link. Titles: "feature: <name>".
const unique = (info: { project: { name: string } }) => `${info.project.name}-${Date.now() % 1_000_000}`;

test("feature: what's new (the pop-up once, then the list)", async ({ page, context }, info) => {
  await signIn(context, forProject(info, "editor", "editor2")); // the two people with an unseen update
  await page.goto("/");
  const popup = page.getByTestId("whats-new-popup");
  await expect(popup).toBeVisible({ timeout: 20_000 });
  await expect(popup).toContainText("סרגל חדש");
  await shot(page, info, "whats-new-popup");
  await popup.getByRole("button").last().click(); // close / later
  await expect(popup).toBeHidden();
  await page.goto("/whats-new");
  await expect(page.getByTestId("whats-new")).toBeVisible();
  await expect(page.getByTestId("whats-new-archive")).toContainText("סרגל חדש");
  await shot(page, info, "whats-new-page");
});

test("feature: meeting photos tab (a member sees the photos)", async ({ page, context }, info) => {
  await signIn(context, "member");
  await page.goto("/learn");
  await page.getByTestId("tab-photos").click();
  await expect(page.getByTestId("photos-tab")).toBeVisible();
  // One chip per meeting; the opening night (11 Nov) is the one with a photo.
  await expect(page.getByTestId("photos-chip").first()).toBeVisible();
  await page.getByTestId("photos-chip").filter({ hasText: /11/ }).click();
  const photo = page.getByTestId("meeting-photo").first();
  await expect(photo).toBeVisible();
  const img = photo.locator("img");
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);
  await shot(page, info, "photos-tab");
});

test("feature: the new-on-LinkedIn card on the personal area", async ({ page, context }, info) => {
  await signIn(context, "member");
  await page.goto("/me");
  const card = page.getByTestId("me-linkedin-new");
  await expect(card).toBeVisible();
  await expect(card).toContainText("14 הימים האחרונים");
  await shot(page, info, "me-linkedin-card");
  await card.getByTestId("me-linkedin-connect").click();
  await expect(page).toHaveURL(/\/members/);
  await page.goto("/me");
  await page.getByTestId("me-linkedin-later").click();
  await expect(page.getByTestId("me-linkedin-new")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("me-linkedin-new")).toHaveCount(0); // kept on this device
});

test("feature: import club members from a CSV file", async ({ page, context }, info) => {
  await signIn(context, "founder");
  const tag = unique(info).replace(/\W/g, "");
  const csv = `email,full_name,role\ncsv-one-${tag}@example.test,ראשון מהקובץ ${tag},member\ncsv-two-${tag}@example.test,שני מהקובץ ${tag},member\n`;
  await page.goto("/admin/members");
  const section = page.locator("section[aria-labelledby='import']");
  await section.locator('input[type="file"]').setInputFiles({ name: "members.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await section.getByRole("button", { name: /ייבוא|הוספה|שליחה/ }).first().click();
  await expect(page.getByTestId("member-row").filter({ hasText: `ראשון מהקובץ ${tag}` })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("member-row").filter({ hasText: `שני מהקובץ ${tag}` })).toBeVisible();
  await shot(page, info, "members-csv");
});

test("feature: attendance export (the season as a CSV)", async ({ page, context }) => {
  await signIn(context, "founder");
  await page.goto("/admin/attendance");
  const link = page.getByTestId("attendance-export");
  await expect(link).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
});

test("feature: upload an HTML lesson and open it as a member", async ({ page, context, browser }, info) => {
  const w = await who();
  await signIn(context, "founder");
  const title = `שיעור בדיקה ${unique(info)}`;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>t</title></head><body><h1>שיעור מהבדיקה</h1><button onclick="document.title='ok'">התחלה</button></body></html>`;
  await page.goto(`/admin/content/${w.event}`);
  await page.locator('input[type="file"]').first().setInputFiles({ name: "my-lesson.html", mimeType: "text/html", buffer: Buffer.from(html) });
  await page.locator('input[name="title"]').first().fill(title);
  await page.getByRole("button", { name: /^העלאה$/ }).click();
  const row = page.getByTestId("event-file").filter({ hasText: title });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText("משחק"); // an HTML lesson is listed as a game
  await shot(page, info, "admin-lesson-uploaded");
  // A member opens it from the workshop page.
  const mctx = await browser.newContext({ locale: "he-IL" });
  await signIn(mctx, "member");
  const mp = await mctx.newPage();
  await mp.goto("/workshops/zero-to-hero-2");
  await mp.getByRole("link", { name: new RegExp(title) }).click();
  await expect(mp).toHaveURL(/\/lessons\//);
  await expect(mp.frameLocator('[data-testid="lesson-frame"]').getByRole("heading", { name: "שיעור מהבדיקה" })).toBeVisible({ timeout: 15_000 });
  await mctx.close();
  // Tidy up: remove it.
  page.on("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "מחיקה" }).click();
  await expect(page.getByTestId("event-file").filter({ hasText: title })).toHaveCount(0);
});

test("feature: a speaker opens the private link, consents, and the admin sees it", async ({ page, context, browser }, info) => {
  const w = await who();
  await signIn(context, "founder");
  await page.goto(`/admin/events/${w.event}`);
  const row = page.getByTestId("speaker-row").first();
  await row.getByRole("button", { name: "יצירת קישור" }).click();
  await expect(row).toContainText("הקישור מוכן");
  const linkInput = row.locator("input:not([type=hidden]):not([type=number])").first(); // the new link is shown once, in a box
  await expect(linkInput).toHaveValue(/\/speaker\//);
  const path = new URL(await linkInput.inputValue()).pathname;
  await shot(page, info, "speaker-link-made");
  // The speaker (a guest) opens it.
  const guest = await browser.newContext({ locale: "he-IL" });
  const gp = await guest.newPage();
  await gp.goto(path);
  await expect(gp.getByRole("heading", { level: 1 })).toBeVisible();
  await gp.locator("label:has(input[name=share_email])").click(); // sharing first, then the field opens
  await gp.locator('input[name="email"]').fill("speaker@example.test");
  await gp.locator("label:has(input[name=consent])").click();
  await shot(gp, info, "speaker-form");
  await gp.getByRole("button", { name: "שליחה" }).click();
  await expect(gp.getByText(/תודה/).first()).toBeVisible({ timeout: 15_000 });
  await guest.close();
  // The admin now sees the speaker has answered.
  await page.goto(`/admin/events/${w.event}`);
  await expect(page.getByTestId("speaker-row").first()).not.toContainText("אין פרטים");
});
