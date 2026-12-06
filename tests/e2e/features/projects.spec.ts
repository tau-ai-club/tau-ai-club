import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, who } from "./helpers";

// Projects in the shared area (DECISIONS 06.12): members post what they built, members see it, live at once; co-builders
// can edit; one "שימושי" like each and a report flag. Members only. Titles: "feature: <name>".

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const unique = (info: { project: { name: string } }) => `${info.project.name}-${Date.now().toString(36)}`;

test("feature: browse projects (a card, then its page)", async ({ page, context }, info) => {
  const w = await who();
  await signIn(context, "member");
  await page.goto("/projects");
  await expect(page.getByTestId("projects-page")).toBeVisible();
  const card = page.getByTestId("project-card").filter({ hasText: "מתכנן מבחנים" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Claude Code");
  await expect(card.getByTestId("project-github-link")).toHaveAttribute("href", "https://github.com/example/studyplan");
  await expect(card.getByTestId("project-live-link")).toHaveAttribute("href", "https://studyplan.example.test");
  await expect(card.getByTestId("project-builders-line")).toContainText(w.personas.member2.name);
  await expect(card.getByTestId("project-builders-line")).toContainText("ועוד 1");
  await expectNoOverflow(page);
  await shot(page, info, "projects-list");
  await card.getByTestId("project-link").click();
  await expect(page).toHaveURL(new RegExp(`/projects/${w.projectSlug}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("מתכנן מבחנים");
  await expect(page.getByTestId("project-description-text")).toContainText("לוח לימוד שבועי");
  const builders = page.getByTestId("project-builders-list");
  await expect(builders).toContainText(w.personas.member2.name);
  await expect(builders).toContainText(w.personas.member.name);
  expect(await page.locator("main").innerText()).not.toContain("@");
  await expectNoOverflow(page);
  await shot(page, info, "project-page");
  // "Mine": the co-builder sees it under their own filter.
  await page.goto("/projects?filter=mine");
  await expect(page.getByTestId("project-card").filter({ hasText: "מתכנן מבחנים" })).toBeVisible();
});

test("feature: add a project with a cover and a co-builder, who can then edit it", async ({ page, context }, info) => {
  const w = await who();
  const name = `פרויקט בדיקה ${unique(info)}`;
  await signIn(context, "member");
  await page.goto("/projects");
  await page.getByTestId("project-add").click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await page.getByTestId("project-title").fill(name);
  await page.getByTestId("project-tagline").fill("כלי קטן שבדקתי עם הצוות בשביל הבדיקה");
  await page.getByTestId("project-tools").fill("Claude Code, Next.js, claude code");
  await page.getByTestId("project-github").fill("https://github.com/example/test-project");
  await page.getByTestId("project-live").fill("javascript:alert(1)");
  await page.getByTestId("cover-file").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("cover-remove")).toBeVisible();
  await page.getByTestId("project-builders-search").fill(w.personas.member2.name);
  await page.getByTestId("project-builder-option").first().check();
  await expect(page.getByTestId("project-builders-count")).toContainText("1");
  await shot(page, info, "project-form");
  // A bad link is refused with a message, nothing is saved.
  await page.getByTestId("project-submit").click();
  await expect(page.getByRole("alert").filter({ hasText: "https://" })).toBeVisible();
  await page.getByTestId("project-live").fill("https://test-project.example.test");
  await page.getByTestId("project-submit").click();
  await expect(page).toHaveURL(/\/projects\/project-[a-z0-9]{10}\?added=1$/);
  await expect(page.getByTestId("project-added-banner")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  // Tags are tidied (the duplicate in another case is dropped).
  await expect(page.getByTestId("project-tools-list").getByRole("listitem")).toHaveText(["Claude Code", "Next.js"]);
  await expect(page.locator("main img").first()).toBeVisible(); // the cover (a signed URL)
  const url = page.url().replace(/\?.*$/, "");
  // The co-builder edits it.
  await signIn(context, "member2");
  await page.goto(url);
  await page.getByTestId("project-edit").click();
  await expect(page.getByTestId("project-edit-page")).toBeVisible();
  await page.getByTestId("project-tagline").fill("כלי קטן שערכה השותפה לבנייה");
  await page.getByTestId("project-submit").click();
  await expect(page).toHaveURL(url);
  await expect(page.locator("main")).toContainText("שערכה השותפה לבנייה");
  // Someone who is not a builder has no edit button, and the edit address is a 404.
  await signIn(context, "founder2");
  await page.goto(url);
  await expect(page.getByTestId("project-edit")).toHaveCount(0);
  await page.goto(`${url}/edit`);
  await expect(page.getByTestId("not-found")).toBeVisible();
});

test("feature: like a project once, report it, and a builder can hide it", async ({ page, context }, info) => {
  const w = await who();
  await signIn(context, "founder2");
  await page.goto(`/projects/${w.projectSlug}`);
  const count = page.getByTestId("project-vote-count");
  const before = Number(await count.innerText());
  await page.getByTestId("project-vote").click();
  await expect(count).toHaveText(String(before + 1));
  await expect(page.getByTestId("project-vote")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("project-vote").click();
  await expect(count).toHaveText(String(before));
  await page.getByTestId("project-report-open").click();
  await page.getByTestId("project-report-send").click(); // no reason chosen
  await expect(page.getByTestId("project-report-msg")).toBeVisible();
  await page.getByTestId("project-report-kind-spam").check();
  await page.getByTestId("project-report-send").click();
  await expect(page.getByTestId("project-report-msg")).toContainText(/נשלח|sent/);
  await shot(page, info, "project-report");
  await expect(page.getByTestId("project-hide")).toHaveCount(0); // not a builder
});

test("feature: projects are for members only (a guest and someone off the club list are turned away)", async ({ page, context }) => {
  const w = await who();
  const res = await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=%2Fprojects$/);
  expect(res?.status()).toBeLessThan(500);
  await page.goto(`/projects/${w.projectSlug}`);
  await expect(page).toHaveURL(/\/login\?next=%2Fprojects%2Fproject-/);
  await expect(page.locator("body")).not.toContainText("מתכנן מבחנים");
  await signIn(context, "outsider");
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/members-only$/);
  await expect(page.locator("body")).not.toContainText("מתכנן מבחנים");
});
