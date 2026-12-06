import { test, expect } from "@playwright/test";
import { expectNoOverflow, forProject, shot, signIn, who } from "./helpers";

// More of the management area: pAIr, initiatives review, toolbox, photos, feedback, what's new, checklist, founders board.
// As a founder unless a test says otherwise. Titles: "feature: <name>".
test.beforeEach(async ({ context }) => {
  await signIn(context, "founder");
});

const unique = (info: { project: { name: string } }) => `${info.project.name}-${Date.now() % 1_000_000}`;

test("feature: pAIr (open a round for a meeting, pick who comes, make conversations, publish)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/admin/pair");
  await expect(page.getByTestId("admin-pair")).toBeVisible();
  await page.getByTestId("pair-meetup").filter({ hasText: forProject(info, "Zero to Hero 3", "צמיחה והון") }).click();
  await expect(page.getByRole("button", { name: /פתיחת שיבוץ/ })).toBeVisible();
  await page.getByRole("button", { name: /פתיחת שיבוץ/ }).click();
  const round = page.getByTestId("admin-pair-round");
  await expect(round).toBeVisible();
  // Who is coming: tick four people (the picker is a list of labels).
  for (const name of [w.personas.member.name, w.personas.member2.name]) await round.locator("label", { hasText: name }).first().click();
  await round.locator("label", { hasText: "יעל אור" }).first().click();
  await round.locator("label", { hasText: "דור כרמי" }).first().click();
  await round.getByRole("button", { name: "שמירת הרשימה" }).click();
  await expect(page.getByText(/נשמר: 4 מגיעים/).first()).toBeVisible({ timeout: 10_000 });
  await round.getByRole("button", { name: /צרו שיבוץ|שבצו מחדש/ }).first().click();
  await expect(page.getByTestId("pair-group").first()).toBeVisible({ timeout: 10_000 });
  expect(await page.getByTestId("pair-group").count()).toBeGreaterThanOrEqual(2);
  await shot(page, info, "pair-groups");
  page.once("dialog", (d) => d.accept());
  await round.getByRole("button", { name: /נעילה ופרסום/ }).click();
  await expect(page.getByText(/פורסם/).first()).toBeVisible({ timeout: 10_000 });
});

test("feature: pAIr 'who met whom' matrix", async ({ page }) => {
  await page.goto("/admin/pair");
  await page.getByRole("link", { name: /מי פגש את מי/ }).click();
  await expect(page.getByTestId("admin-pair-matrix")).toBeVisible();
  await expect(page.getByTestId("pair-matrix-list")).toBeAttached(); // the per-member list (shown on phones)
});

test("feature: review an initiative (approve it with the club switch; send another back with a note)", async ({ page, browser }, info) => {
  const t1 = `יוזמה לאישור ${unique(info)}`;
  const t2 = `יוזמה להחזרה ${unique(info)}`;
  // Two members' proposals, made the way a member makes them.
  const mctx = await browser.newContext({ locale: "he-IL" });
  await signIn(mctx, "member2");
  const mp = await mctx.newPage();
  for (const t of [t1, t2]) {
    await mp.goto("/initiatives/new");
    await mp.locator('input[name="title"]').fill(t);
    await mp.locator('textarea[name="summary"]').fill("תיאור קצר של היוזמה.");
    await mp.getByTestId("submit").click();
    await expect(mp).toHaveURL(/filter=mine/);
  }
  await page.goto("/admin/initiatives");
  const a = page.getByTestId("admin-initiative").filter({ hasText: t1 });
  await expect(a).toBeVisible();
  await shot(page, info, "admin-initiatives");
  await a.getByTestId("club-switch").click({ force: true }); // "this is a club initiative"
  await a.getByTestId("approve").click();
  await expect(page.getByTestId("review-done")).toBeVisible();
  const b = page.getByTestId("admin-initiative").filter({ hasText: t2 });
  await b.getByTestId("return-open").click();
  await b.locator('textarea[name="note"][required]').fill("תוסיפו תאריך ומקום ונאשר.");
  await b.getByTestId("return").click();
  await expect(page.getByTestId("review-done")).toBeVisible();
  // The member sees both answers.
  await expect(async () => {
    await mp.goto("/initiatives?filter=mine");
    await expect(mp.getByTestId("my-proposal").filter({ hasText: t2 }).getByTestId("admin-note")).toContainText("תוסיפו תאריך", { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await mp.goto("/initiatives?filter=club");
  await expect(mp.getByText(t1)).toBeVisible();
  await mctx.close();
});

test("feature: toolbox admin (hide an item and bring it back)", async ({ page }, info) => {
  await page.goto("/admin/toolbox");
  await expect(page.getByTestId("admin-toolbox")).toBeVisible();
  page.on("dialog", (d) => d.accept());
  const row = page.getByTestId("admin-tool").first();
  await row.getByTestId("admin-tool-hide").click();
  await expect(row).toContainText(/מוסתר/);
  await shot(page, info, "admin-toolbox");
  await row.getByRole("button", { name: /החזרה לאוויר/ }).click();
  await expect(row).not.toContainText(/מוסתר/);
});

test("feature: meeting photos admin (set the album link, upload a photo, remove it)", async ({ page }, info) => {
  await page.goto("/admin/photos?event=cohort-02-opening"); // the opening night already has one seeded photo
  await expect(page.getByTestId("photos-meetings")).toBeVisible();
  const before = await page.getByTestId("admin-photo").count(); // the seeded one (and anything an earlier run left)
  expect(before).toBeGreaterThanOrEqual(1);
  await page.locator('input[name="drive_url"]').fill("https://drive.google.com/drive/folders/test-folder");
  await page.getByRole("button", { name: "שמירת הקישור" }).click();
  await expect(page.getByText(/נשמר|עודכן/).first()).toBeVisible();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByTestId("photo-file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("admin-photo")).toHaveCount(before + 1, { timeout: 20_000 });
  await expectNoOverflow(page);
  await shot(page, info, "admin-photos");
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("admin-photo").last().getByRole("button", { name: /הסרה|מחיקה/ }).click();
  await expect(page.getByTestId("admin-photo")).toHaveCount(before);
});

test("feature: feedback results (anonymous scores and notes per meeting)", async ({ page }, info) => {
  await page.goto("/admin/feedback");
  await expect(page.getByTestId("feedback-results")).toBeVisible();
  await expect(page.getByTestId("feedback-result").first()).toBeVisible();
  await expect(page.getByTestId("feedback-avg").first()).toContainText(/4|5/);
  await shot(page, info, "admin-feedback");
});

test("feature: write what's new (save as a draft, then delete it)", async ({ page }, info) => {
  const title = `חדש ${unique(info)}`.slice(0, 40);
  await page.goto("/admin/whats-new");
  await page.getByTestId("update-title_he").first().fill(title);
  await page.getByTestId("update-line_he").first().fill("שורה קצרה על מה שחדש באתר");
  await page.getByTestId("update-button_he").first().fill("לצפייה");
  await expect(page.getByTestId("update-preview").first()).toBeVisible();
  await shot(page, info, "admin-whats-new");
  await page.getByTestId("update-draft").first().click();
  const row = page.getByTestId("admin-update").filter({ hasText: title });
  await expect(row).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await row.locator("summary").click(); // each entry opens like a drawer
  await row.getByRole("button", { name: "מחיקה" }).click();
  await expect(page.getByTestId("admin-update").filter({ hasText: title })).toHaveCount(0);
});

test("feature: the pre-session checklist (mark a step \"not needed\", then undo)", async ({ page }, info) => {
  await page.goto("/admin/checklist");
  await expect(page.getByTestId("session-checklist")).toBeVisible();
  await expect(page.getByTestId("session-picker")).toBeVisible();
  // The steps tick themselves from the site's data; a person can mark one "not needed". (An earlier run may have marked
  // some, so pick one that still says "not needed" on its button.)
  const open = page.getByTestId("step").filter({ has: page.getByRole("button", { name: "לא נדרש", exact: true }) }).first();
  const title = (await open.locator("p").first().innerText()).trim();
  const same = page.getByTestId("step").filter({ hasText: title });
  await open.getByRole("button", { name: "לא נדרש", exact: true }).click();
  await expect(same).toHaveAttribute("data-state", "not_needed");
  await shot(page, info, "admin-checklist");
  await same.getByRole("button", { name: /לבטל/ }).click();
  await expect(same).toHaveAttribute("data-state", "open");
});

test("feature: founders' board (create a task, move it, comment, delete it)", async ({ page }, info) => {
  const title = `משימה מהבדיקה ${unique(info)}`;
  await page.goto("/admin/tasks");
  await expect(page.getByTestId("founders-board")).toBeVisible();
  await page.getByTestId("new-task").first().click();
  await expect(page).toHaveURL(/\/admin\/tasks\/new/);
  await page.locator('input[name="title"]').fill(title);
  await page.getByRole("button", { name: "הוספת המשימה" }).click();
  await expect(page).toHaveURL(/\/admin\/tasks/);
  const card = page.getByTestId("task-card").filter({ hasText: title });
  await expect(card).toBeVisible();
  await card.getByTestId("status-button").click();
  await page.getByRole("menuitem", { name: /בעבודה/ }).or(page.getByRole("menuitemradio", { name: /בעבודה/ })).or(page.getByRole("option", { name: /בעבודה/ })).first().click();
  await expect(page.getByTestId("column-doing")).toContainText(title);
  await shot(page, info, "founders-board");
  await card.getByRole("link").first().click();
  await expect(page.getByTestId("task-title")).toContainText(title);
  await page.locator("textarea").first().fill("הערה מהבדיקה");
  await page.getByRole("button", { name: "שליחה" }).click();
  await expect(page.getByText("הערה מהבדיקה").first()).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "מחיקה" }).first().click();
  await expect(page).toHaveURL(/\/admin\/tasks$/);
  await expect(page.getByTestId("task-card").filter({ hasText: title })).toHaveCount(0);
});

test("feature: tracking overview (what needs attention, next meeting, members, attendance per meeting)", async ({ page }) => {
  await page.goto("/admin/overview");
  await expect(page.getByTestId("admin-home")).toBeVisible();
  await expect(page.getByTestId("admin-attention")).toBeVisible();
  await expect(page.getByTestId("admin-next")).toBeVisible();
  await expect(page.getByTestId("admin-members-total")).toBeVisible();
  await expect(page.getByTestId("admin-session").first()).toBeVisible();
});
