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

// Manual marks, per session (DECISIONS 14.12, option B): only the editor gets "edit by hand"; everyone who sees
// attendance sees a white dot on a cell set by hand and the "manual" count on the session card.
test("feature: manual attendance (editor marks and returns a mark; founder and owner only look)", async ({ page, context }, info) => {
  const w = await who();
  const fake = forProject(info, w.fakeIds[0], w.fakeIds[1]); // each project its own member; they are not in the seeded Luma file
  const card = () => page.getByTestId("session-uploads").filter({ hasText: EVENT_TITLE });
  const row = () => card().locator(`[data-testid="manual-row"][data-member="${fake}"]`);
  const manualCells = page.locator('[data-testid="attendance-grid"] td[data-manual="true"]');

  await signIn(context, "founder2"); // the editor
  await page.goto("/admin/attendance");
  await card().getByTestId("manual-toggle").click();
  await expect(card().getByTestId("manual-panel")).toBeVisible();
  // Search narrows the list, filters work.
  const rowName = (await row().locator("b").innerText()).trim();
  await card().getByTestId("manual-search").fill(rowName);
  await expect(card().getByTestId("manual-row")).toHaveCount(1);
  await card().getByTestId("manual-search").fill("");
  await card().getByTestId("manual-filter-came").click();
  await expect(card().getByTestId("manual-row").first()).toHaveAttribute("data-status", "came");
  await card().getByTestId("manual-filter-all").click();
  // Mark him as having come: saved at once.
  await expect(row()).toHaveAttribute("data-status", "none");
  await row().getByTestId("manual-set-came").click();
  await expect(row()).toHaveAttribute("data-status", "came");
  await expect(row().getByTestId("manual-reset")).toBeVisible();
  await expectNoOverflow(page);
  await shot(page, info, "attendance-manual-editor");
  await page.goto("/admin/attendance");
  await expect(card().getByTestId("manual-count")).toBeVisible();
  await expect(manualCells.first()).toBeVisible();

  // A founder and the owner see the mark and the count, with no way to change anything.
  for (const persona of ["founder", "owner"] as Persona[]) {
    await signIn(context, persona);
    await page.goto("/admin/attendance");
    await expect(page.getByTestId("attendance-view-only")).toBeVisible();
    await expect(page.getByTestId("manual-toggle")).toHaveCount(0);
    await expect(card().getByTestId("manual-count")).toBeVisible();
    await expect(manualCells.first()).toBeVisible();
  }

  // The editor takes the mark back to the file's value (the file never had him: nothing).
  await signIn(context, "founder2");
  await page.goto("/admin/attendance");
  await card().getByTestId("manual-toggle").click();
  await row().getByTestId("manual-reset").click();
  await expect(row()).toHaveAttribute("data-status", "none");
  await expect(row().getByTestId("manual-reset")).toHaveCount(0);
});
