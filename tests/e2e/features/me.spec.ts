import { test, expect } from "@playwright/test";
import { expectNoOverflow, openProfileEditor, shot, signIn, who } from "./helpers";

// The member's personal area (/me) and what hangs off it. Titles: "feature: <name>".
test.beforeEach(async ({ context }) => {
  await signIn(context, "member");
});

test("feature: the personal area at a glance (hello, season timeline, upcoming meetings)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/me");
  await expect(page.getByTestId("me-hello")).toContainText(w.personas.member.name.split(" ")[0]);
  await expect(page.getByTestId("season-timeline")).toBeVisible();
  await expect(page.getByTestId("me-upcoming")).toBeVisible();
  await expect(page.getByTestId("me-upcoming").getByRole("link").first()).toHaveAttribute("href", /\/events\//);
  await expectNoOverflow(page);
  await shot(page, info, "me");
  // "View as members see it" leads to the public member profile.
  await page.getByRole("link", { name: /לצפייה כפי שחברים רואים/ }).click();
  await expect(page).toHaveURL(new RegExp(`/members/${w.ids.member}$`));
});

test("feature: edit my profile (bio, degree, links)", async ({ page }, info) => {
  await page.goto("/me");
  await openProfileEditor(page);
  const editor = page.getByTestId("profile-editor");
  const bio = `מעדכן/ת את הפרופיל מהבדיקה (${info.project.name})`;
  await editor.locator('textarea[name="bio_he"]').fill(bio);
  await editor.locator('input[name="program"]').fill("תואר שני, בדיקות");
  await editor.getByRole("button", { name: "שמירת הפרופיל" }).click();
  await expect(page.getByText("הפרופיל נשמר.").first()).toBeVisible({ timeout: 15_000 });
  await shot(page, info, "profile-saved");
  // Other members see it on the public profile page.
  const w = await who();
  await page.goto(`/members/${w.ids.member}`);
  await expect(page.getByTestId("member-profile")).toContainText(bio);
  await expect(page.getByTestId("member-profile")).toContainText("תואר שני, בדיקות");
});

test("feature: share a phone number and email with the club (and hide them again)", async ({ page, browser }, info) => {
  const w = await who();
  await page.goto("/me");
  await openProfileEditor(page);
  const fields = page.getByTestId("contact-fields");
  await fields.locator('input[name="phone"]').fill("050-0000000");
  await fields.locator('input[name="contact_email"]').fill("shared@example.test");
  await fields.locator('label:has(input[name="share_phone"])').click();
  await fields.locator('label:has(input[name="share_email"])').click();
  await page.getByTestId("profile-editor").getByRole("button", { name: "שמירת הפרופיל" }).click();
  await expect(page.getByText("הפרופיל נשמר.").first()).toBeVisible({ timeout: 15_000 });
  // Another member now sees them.
  const other = await browser.newContext({ locale: "he-IL" });
  await signIn(other, "member2");
  const p2 = await other.newPage();
  await p2.goto(`/members/${w.ids.member}`);
  await expect(p2.getByTestId("member-contact")).toContainText("050-0000000");
  await expect(p2.getByTestId("member-contact")).toContainText("shared@example.test");
  await shot(p2, info, "contact-shown");
  // Hide again.
  await page.goto("/me");
  await openProfileEditor(page);
  await page.getByTestId("contact-fields").locator('label:has(input[name="share_phone"])').click();
  await page.getByTestId("contact-fields").locator('label:has(input[name="share_email"])').click();
  await page.getByTestId("profile-editor").getByRole("button", { name: "שמירת הפרופיל" }).click();
  await expect(page.getByText("הפרופיל נשמר.").first()).toBeVisible({ timeout: 15_000 });
  await p2.reload();
  await expect(p2.getByTestId("member-contact")).toHaveCount(0);
  await other.close();
});

test("feature: add and remove another email address for matching Luma guests", async ({ page }) => {
  await page.goto("/me");
  const extra = `second-${Date.now()}@example.test`;
  await openProfileEditor(page);
  await page.getByTestId("luma-input").fill(extra);
  await page.getByTestId("luma-add").click();
  await expect(page.getByTestId("luma-emails")).toContainText(extra);
  await page.getByTestId("luma-emails").locator('[data-testid="luma-email"]', { hasText: extra }).getByTestId("luma-remove").click();
  await expect(page.getByTestId("luma-emails")).not.toContainText(extra);
});

test("feature: my attendance (which meetings I came to)", async ({ page }) => {
  await page.goto("/me");
  const att = page.getByTestId("my-attendance");
  await expect(att).toBeVisible();
  await expect(att).toContainText("Zero to Hero 1"); // seeded: checked in
});

test("feature: calendar feeds (one meeting and the whole season)", async ({ page, request }) => {
  await page.goto("/me");
  const season = page.getByTestId("me-season-ics");
  const href = (await season.getAttribute("href")) ?? "";
  expect(href).toMatch(/\.ics|calendar/);
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  const text = await res.text();
  expect(text).toContain("BEGIN:VCALENDAR");
  expect(text).toContain("Zero to Hero");
  const one = page.getByTestId("me-event-ics").first();
  const r2 = await page.request.get((await one.getAttribute("href")) ?? "");
  expect(r2.status()).toBe(200);
  expect(await r2.text()).toContain("BEGIN:VEVENT");
  // A guest gets nothing from the same address.
  const guest = await request.get(href, { maxRedirects: 0 });
  expect(guest.status()).not.toBe(200);
});

test("feature: the first-login welcome page", async ({ page }) => {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main a[href*='/me']").first()).toBeVisible();
});

test("feature: sign out", async ({ page }) => {
  await page.goto("/me");
  // The button is a plain form POST that clears the cookies and redirects: wait for that to finish (a goto while it is
  // in flight aborts it, and the session survives).
  const done = page.waitForResponse((r) => r.url().includes("/api/auth/signout") && r.request().method() === "POST");
  await page.getByRole("button", { name: /יציאה/ }).first().click();
  await done;
  await page.waitForLoadState("load");
  await page.goto("/me");
  await expect(page).toHaveURL(/\/login/);
});

test("feature: upload a profile photo", async ({ page }, info) => {
  await page.goto("/me");
  await openProfileEditor(page);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator('input[type="file"][name="photo"]').setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "העלאה" }).click();
  await expect(page.getByText("התמונה עודכנה.").first()).toBeVisible({ timeout: 15_000 });
  await shot(page, info, "photo");
  // Take it off again (the remove button shows once the page has the new photo).
  await page.reload();
  await openProfileEditor(page);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "הסרת התמונה" }).click();
  await expect(page.getByRole("button", { name: "הסרת התמונה" })).toHaveCount(0);
});

test("feature: pAIr, the member's conversation partner (confirm the meeting and undo)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/me");
  const slot = page.getByTestId("me-game-slot");
  await expect(slot).toBeVisible();
  await expect(slot).toContainText(w.personas.member2.name); // the seeded partner
  const confirm = slot.getByRole("button", { name: /הפגישה התקיימה/ });
  await confirm.click();
  await expect(slot.getByTestId("pair-confirmed")).toBeVisible();
  await shot(page, info, "pair-confirmed");
  await slot.getByTestId("pair-undo").click();
  await expect(slot.getByRole("button", { name: /הפגישה התקיימה/ })).toBeVisible();
});

test("feature: the meeting games card before a conversation is published (teaser, nothing to click)", async ({ page, context }, info) => {
  await signIn(context, "founder2"); // not in any published pAIr round
  await page.goto("/me");
  const slot = page.getByTestId("me-game-slot");
  await expect(slot).toBeVisible();
  await expect(slot).toContainText("משחקי היכרות");
  await expect(slot.getByRole("link")).toHaveCount(0);
  await expect(slot.getByRole("button")).toHaveCount(0);
  await expectNoOverflow(page);
  await shot(page, info, "games-teaser");
});
