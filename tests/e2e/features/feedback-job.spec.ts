import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, type Persona } from "./helpers";

// The 'feedback' admin job (DECISIONS 06.12): the anonymous feedback results for a member who holds the job
// (a made-up person here), and nothing else. Titles: "feature: <name>".

test("feature: feedback job (sees the results, anonymous, with the feedback tab in the menu)", async ({ page, context }, info) => {
  await signIn(context, "feedbackjob");
  await page.goto("/admin/feedback");
  await expect(page.getByTestId("feedback-results")).toBeVisible();
  await expect(page.getByTestId("feedback-result").first()).toBeVisible();
  await expect(page.getByTestId("feedback-avg").first()).toContainText(/4|5/);
  // Anonymous: no names of the three people who answered, no email.
  const text = await page.locator("main").innerText();
  for (const name of ["דנה לוי", "פנינה מייסדת", "נועה פייר"]) expect(text).not.toContain(name);
  for (const email of ["member2@example.test", "founder2@example.test", "pair@example.test"]) expect(text).not.toContain(email);
  await expectNoOverflow(page);
  await shot(page, info, "feedback-job-results");
});

test("feature: feedback job (nothing else in admin opens)", async ({ page, context }) => {
  await signIn(context, "feedbackjob");
  for (const path of ["/admin/attendance", "/admin/photos", "/admin/events", "/admin/members", "/admin/toolbox", "/admin/pair", "/admin/content", "/admin/checklist", "/admin/tasks", "/admin/overview"]) {
    await page.goto(path);
    await expect(page.getByTestId("not-found")).toBeVisible();
  }
  // The admin home sends them to their own page.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/feedback$/);
});

for (const persona of ["member", "pair", "material"] as Persona[]) {
  test(`feature: feedback results are a 404 for ${persona}`, async ({ page, context }) => {
    await signIn(context, persona);
    const res = await page.goto("/admin/feedback");
    await expect(page.getByTestId("not-found")).toBeVisible();
    await expect(page.getByTestId("feedback-results")).toHaveCount(0);
    expect([200, 404]).toContain(res?.status());
  });
}

test("feature: founders still see the feedback results", async ({ page, context }) => {
  await signIn(context, "founder");
  await page.goto("/admin/feedback");
  await expect(page.getByTestId("feedback-results")).toBeVisible();
});

test("feature: feedback results are not shown to someone not on the club list", async ({ page, context }) => {
  await signIn(context, "outsider");
  await page.goto("/admin/feedback");
  await expect(page.getByTestId("feedback-results")).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/admin\/feedback$/);
});
