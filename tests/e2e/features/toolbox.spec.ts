import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, who } from "./helpers";

// The Toolbox: a public library of skills, agents, plugins and lessons that members add to. Titles: "feature: <name>".

test("feature: browse the toolbox (search and topic tiles)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/toolbox");
  await expect(page.getByTestId("toolbox-page")).toBeVisible();
  await expect(page.getByTestId("topic-tiles")).toBeVisible();
  const card = page.getByTestId("tool-card").filter({ hasText: "סקיל לדוגמה" }).first();
  await expect(card).toBeVisible();
  await page.getByTestId("toolbox-search").fill("סיכום");
  await expect(page.getByTestId("tool-card").first()).toContainText("סיכום מאמרים");
  await page.getByTestId("toolbox-search").fill("zzzz-nothing");
  await expect(page.getByTestId("tool-card")).toHaveCount(0);
  await page.getByTestId("toolbox-search").fill("");
  await expectNoOverflow(page);
  await shot(page, info, "toolbox");
  // A topic tile that has an item opens that topic; the card links to the item.
  await page.getByTestId("tool-card").filter({ hasText: "סקיל לדוגמה" }).first().getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/toolbox/${w.toolSlug}$`));
});

test("feature: open a toolbox item (copy, paste, try, and where it comes from)", async ({ page }, info) => {
  const w = await who();
  await page.goto(`/toolbox/${w.toolSlug}`);
  await expect(page.getByTestId("tool-title-h1")).toContainText("סקיל לדוגמה");
  await expect(page.getByTestId("tool-steps")).toBeVisible();
  await expect(page.getByTestId("tool-install-text")).toContainText("npx example-skill install");
  await expect(page.getByTestId("tool-source-link")).toHaveAttribute("href", "https://github.com/example/summarize-skill");
  await expect(page.getByTestId("tool-source-host")).toContainText("github.com");
  await expect(page.getByTestId("tool-unreviewed")).toBeVisible(); // not yet reviewed by the club
  await shot(page, info, "tool");
  await page.getByRole("link", { name: /כל הכלים/ }).click();
  await expect(page).toHaveURL(/\/toolbox$/);
});

test("feature: add a tool to the toolbox (a member)", async ({ page, context }, info) => {
  await signIn(context, "member");
  await page.goto("/toolbox/new");
  await expect(page.getByTestId("tool-new-page")).toBeVisible();
  const title = `כלי מהבדיקה ${info.project.name} ${Date.now() % 100000}`;
  await page.getByTestId("tool-title").fill(title);
  await page.getByTestId("tool-why").fill("עוזר לבדוק שהספרייה עובדת מההתחלה ועד הסוף, בלי לנחש.");
  await page.locator('input[name="topics"]').first().check({ force: true });
  await page.getByTestId("tool-install").fill("npx test-tool run");
  await page.locator('input[name="ba_mode"][value="text"]').check({ force: true });
  await page.locator('textarea[name="before_text"]').fill("לפני: מאמר ארוך");
  await page.locator('textarea[name="after_text"]').fill("אחרי: חמש נקודות");
  await shot(page, info, "tool-new-form");
  await page.getByTestId("tool-submit").click();
  await expect(page).toHaveURL(/\/toolbox\/tool-/);
  await expect(page.getByTestId("tool-title-h1")).toContainText(title);
  await expect(page.getByTestId("tool-added-by")).toContainText("מוני"); // first name and initial
});

test("feature: edit my own toolbox item (and others can't)", async ({ page, context }) => {
  const w = await who();
  await signIn(context, "member2"); // the seeded item's owner
  await page.goto(`/toolbox/${w.toolSlug}`);
  await page.getByTestId("tool-edit").click();
  await expect(page.getByTestId("tool-edit-page")).toBeVisible();
  const field = page.getByTestId("tool-title");
  const newTitle = "סקיל לדוגמה: סיכום מאמרים";
  await field.fill(newTitle);
  await page.getByRole("button", { name: /שמירה|פרסום|עדכון/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/toolbox/${w.toolSlug}$`));
  // Someone else gets a 404 on the edit address.
  await signIn(context, "member");
  const res = await page.goto(`/toolbox/${w.toolSlug}/edit`);
  expect(res?.status()).toBe(404);
});

test("feature: upvote, save and report a toolbox item", async ({ page, context }, info) => {
  const w = await who();
  await signIn(context, "member");
  await page.goto(`/toolbox/${w.toolSlug}`);
  const vote = page.getByTestId("tool-vote");
  const count = page.getByTestId("tool-vote-count");
  const before = Number((await count.innerText()).replace(/\D/g, "") || 0);
  await vote.click();
  await expect(count).toHaveText(String(before + 1));
  await vote.click();
  await expect(count).toHaveText(String(before));
  await page.getByTestId("tool-save").click();
  await expect(page.getByTestId("tool-save")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("tool-save").click();
  await page.getByTestId("tool-report-open").click();
  await shot(page, info, "tool-report");
  await expect(page.getByTestId("tool-report-box")).toBeVisible();
  await page.getByTestId("tool-report-text").fill("בדיקה: הקישור לא נפתח");
  await page.getByTestId("tool-report-send").click();
  await expect(page.getByTestId("tool-report-msg")).toBeVisible();
});
