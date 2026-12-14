import { test, expect } from "@playwright/test";
import { expectNoOverflow, forProject, shot, signIn, who, type Persona } from "./helpers";

// DECISIONS 13.12: ONE person edits attendance (the Luma uploads and Luma links): whoever holds the 'attendance'
// job; in this seed that is the second founder. The other founder and the site owner see the same screens,
// read-only: no upload controls. (The database refuses their writes too: scripts/rls-launch.mjs, rls-attendance-job.mjs.)
// Titles: "feature: <name>".

const EVENT_TITLE = "יזמות וטכנולוגיה";

async function openEventEditor(page: import("@playwright/test").Page) {
  await page.goto("/admin/events");
  await page.getByTestId("admin-events").locator("li").filter({ hasText: EVENT_TITLE }).first().getByRole("link", { name: "עריכה" }).click();
  await expect(page.getByTestId("attendance-panel")).toBeVisible();
}

for (const persona of ["founder", "owner"] as Persona[]) {
  test(`feature: attendance is read-only for ${persona === "founder" ? "a founder without the job" : "the site owner"}`, async ({ page, context }, info) => {
    await signIn(context, persona);
    const w = await who();
    // The season table and the export are there.
    await page.goto("/admin/attendance");
    await expect(page.getByTestId("attendance-grid")).toBeVisible();
    await expect(page.getByTestId("attendance-row").filter({ hasText: w.personas.member.name })).toBeVisible();
    await expect(page.getByTestId("attendance-export")).toBeVisible();
    // The uploads list shows where each session stands, with no upload control.
    await expect(page.getByTestId("attendance-uploads")).toBeVisible();
    await expect(page.getByTestId("upload-open")).toHaveCount(0);
    await expect(page.getByTestId("attendance-file")).toHaveCount(0);
    await expectNoOverflow(page);
    await shot(page, info, `attendance-view-only-${persona}`);
    // The numbers on the meeting's own page, again with no upload.
    await openEventEditor(page);
    await expect(page.getByTestId("attendance-counts")).toBeVisible();
    await expect(page.getByTestId("attendance-file")).toHaveCount(0);
    await expect(page.getByTestId("attendance-save")).toHaveCount(0);
  });
}

test("feature: attendance editor (the job holder) sees the upload controls", async ({ page, context }, info) => {
  await signIn(context, "founder2");
  await page.goto("/admin/attendance");
  await expect(page.getByTestId("attendance-grid")).toBeVisible();
  await expect(page.getByTestId("upload-open").first()).toBeVisible();
  await expectNoOverflow(page);
  await shot(page, info, "attendance-editor-uploads");
  await openEventEditor(page);
  await expect(page.getByTestId("attendance-file")).toBeAttached();
});

// Luma links decide who an upload marks present, so removing one is editing attendance too (security M1, 13.12):
// the "remove" button next to a Luma address in /admin/members is for the editor only.
test("feature: a Luma link's remove button is for the attendance editor only", async ({ page, context }, info) => {
  const holder = forProject(info, "member", "member2"); // each project its own member, as the other profile tests do
  const extra = `edit-link-${Date.now()}@example.test`;
  await signIn(context, holder);
  await page.goto("/me");
  await page.getByTestId("profile-edit-toggle").click();
  await page.getByTestId("luma-input").fill(extra);
  await page.getByTestId("luma-add").click();
  await expect(page.getByTestId("luma-emails")).toContainText(extra);

  const chip = () => page.locator('li:has(> [data-testid="luma-added-by"])').filter({ hasText: extra });
  for (const persona of ["founder", "owner"] as Persona[]) {
    await signIn(context, persona);
    await page.goto("/admin/members");
    await expect(chip(), `${persona} sees the link`).toBeVisible();
    await expect(chip().getByRole("button"), `${persona} has no remove button`).toHaveCount(0);
  }
  await signIn(context, "founder2");
  await page.goto("/admin/members");
  await expect(chip().getByRole("button"), "the editor can remove it").toHaveCount(1);

  // Put the data back: the member removes their own link again.
  await signIn(context, holder);
  await page.goto("/me");
  await page.getByTestId("profile-edit-toggle").click();
  await page.getByTestId("luma-emails").locator('[data-testid="luma-email"]', { hasText: extra }).getByTestId("luma-remove").click();
  await expect(page.getByTestId("luma-emails")).not.toContainText(extra);
});
