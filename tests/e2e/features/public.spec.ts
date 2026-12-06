import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, who } from "./helpers";

// Public side and log-in. Every test is titled "feature: <name>" (the list: tests/FEATURES.md).

test("feature: home page for a guest (hero, about, speakers, founders, partners)", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("בונים עם AI");
  await expect(page.getByTestId("club-about")).toBeVisible();
  await expect(page.getByTestId("season-speakers")).toBeVisible();
  expect(await page.getByTestId("season-speaker").count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId("club-founders")).toBeVisible();
  await expect(page.getByTestId("club-partners")).toBeVisible();
  // The schedule is members only: a guest gets the loading slot at most, never the card.
  await expect(page.getByTestId("next-event-card")).toHaveCount(0);
  await expectNoOverflow(page);
  await shot(page, info, "home-guest");
});

test("feature: switch the language Hebrew <-> English", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByRole("link", { name: "English" }).first().click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Building with AI");
  await shot(page, info, "home-en");
  await page.getByRole("link", { name: "עברית" }).first().click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
});

test("feature: season speakers link out to LinkedIn", async ({ page }) => {
  await page.goto("/");
  const first = page.getByTestId("season-speaker").first().getByTestId("speaker-linkedin");
  await expect(first).toHaveAttribute("href", /^https:\/\/(www\.)?linkedin\.com\//);
  await expect(first).toHaveAttribute("target", "_blank");
});

test("feature: a guest who opens a members page is sent to log in and comes back after", async ({ page }) => {
  for (const path of ["/me", "/members", "/learn", "/initiatives", "/whats-new", "/events/zero-to-hero-3", "/admin"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path).replace(/%/g, "%")}`));
    await expect(page.getByTestId("email-form")).toBeVisible();
  }
});

test("feature: log in with an email code, then land in the personal area", async ({ page }, info) => {
  const w = await who();
  await page.goto("/login?next=%2Fme");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("כניסה לחברים");
  await page.getByTestId("email-form").locator('input[name="email"]').fill(w.personas.member.email);
  await shot(page, info, "login-email");
  await page.getByRole("button", { name: "שלחו לי קוד" }).click();
  const form = page.getByTestId("code-form");
  await expect(form).toBeVisible();
  await form.locator('input[name="code"]').fill("123456");
  await shot(page, info, "login-code");
  await form.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByTestId("me-hello")).toContainText(w.personas.member.name.split(" ")[0]);
});

test("feature: a wrong log-in code is refused with a message", async ({ page }) => {
  const w = await who();
  await page.goto("/login?next=%2Fme");
  await page.getByTestId("email-form").locator('input[name="email"]').fill(w.personas.member2.email);
  await page.getByRole("button", { name: "שלחו לי קוד" }).click();
  const form = page.getByTestId("code-form");
  await form.locator('input[name="code"]').fill("000000");
  await form.getByRole("button").first().click();
  await expect(page).not.toHaveURL(/\/me$/);
  await expect(page.getByTestId("code-form")).toBeVisible();
  await expect(page.getByRole("alert").first()).toBeVisible();
});

test("feature: someone signed in but not on the club list gets the members-only door", async ({ page, context }, info) => {
  await signIn(context, "outsider");
  await page.goto("/me");
  await expect(page).toHaveURL(/\/members-only$/);
  await expect(page.getByTestId("members-only")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("המועדון סגור לחברים בלבד");
  await shot(page, info, "members-only");
});

test("feature: an unknown address shows the not-found page", async ({ page }) => {
  const res = await page.goto("/no-such-page-here");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("העמוד לא נמצא")).toBeVisible();
  await page.getByRole("link", { name: "לדף הבית" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});
