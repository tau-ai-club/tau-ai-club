import { test, expect } from "@playwright/test";
import { expectNoOverflow, shot, signIn, who } from "./helpers";

// The management area, as a founder. Titles: "feature: <name>". (Who may open what is covered by tests/m3/admin-access.spec.ts.)
test.beforeEach(async ({ context }) => {
  await signIn(context, "founder");
});

const unique = (info: { project: { name: string } }) => `${info.project.name}-${Date.now() % 1_000_000}`;

test("feature: admin home (setup list, my tasks, next lecture, attendance, initiatives, photos)", async ({ page }, info) => {
  await page.goto("/admin");
  await expect(page.getByTestId("manage-home")).toBeVisible();
  await expect(page.getByTestId("home-next")).toBeVisible();
  await expect(page.getByTestId("home-attendance")).toBeVisible();
  await expect(page.getByTestId("home-initiatives")).toBeVisible();
  await expect(page.getByTestId("home-photos")).toBeVisible();
  await expectNoOverflow(page);
  await shot(page, info, "admin-home");
  await page.getByTestId("to-board").click();
  await expect(page).toHaveURL(/\/admin\/tasks/);
});

test("feature: edit a meeting (events list, then the edit form)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/admin/events");
  await expect(page.getByTestId("admin-events")).toContainText("Zero to Hero 2");
  await page.getByTestId("admin-events").locator("li").filter({ hasText: "Zero to Hero 2" }).getByRole("link", { name: "עריכה" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/events/${w.event}$`));
  const blurb = `עודכן בבדיקה ${unique(info)}`;
  await page.locator('textarea[name="blurb_he"]').fill(blurb);
  await page.getByRole("button", { name: "שמירה" }).first().click();
  await expect(page.getByText("נשמר.").first()).toBeVisible();
  await page.goto(`/admin/events/${w.event}`);
  await expect(page.locator('textarea[name="blurb_he"]')).toHaveValue(blurb);
  await shot(page, info, "admin-event-edit");
});

test("feature: create a new meeting as a draft", async ({ page }, info) => {
  const slug = `test-meeting-${unique(info)}`;
  await page.goto("/admin/events/new");
  await expect(page.getByTestId("flyer-import")).toBeVisible(); // fill from Luma or a flyer
  await page.locator('input[name="title_he"]').fill(`מפגש בדיקה ${slug}`);
  await page.locator('input[name="title_en"]').fill(`Test meeting ${slug}`);
  await page.locator('input[name="slug"]').fill(slug);
  await page.locator('input[name="starts_at"]').fill("2027-02-10T18:00");
  await page.locator('input[name="ends_at"]').fill("2027-02-10T20:00");
  await page.getByRole("button", { name: "יצירת אירוע" }).click();
  await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]{36}/);
  await page.goto("/admin/events");
  await expect(page.getByTestId("admin-events")).toContainText(slug);
  await shot(page, info, "admin-event-created");
});

test("feature: venues (add, save, remove)", async ({ page }, info) => {
  const name = `מקום בדיקה ${unique(info)}`;
  await page.goto("/admin/venues");
  await expect(page.getByTestId("admin-venues")).toBeVisible();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "הוספה" }) }).first();
  await add.locator('input[name="name_he"]').fill(name);
  await add.locator('input[name="name_en"]').fill(`Test venue ${unique(info)}`);
  await add.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("admin-venues")).toContainText(name);
  await shot(page, info, "admin-venues");
  page.on("dialog", (d) => d.accept());
  const venue = page.getByTestId("admin-venues").locator("li").filter({ hasText: name });
  await venue.locator("summary").click(); // each venue opens like a drawer
  await venue.getByRole("button", { name: "הסרה" }).click();
  await expect(page.getByTestId("admin-venues")).not.toContainText(name);
});

test("feature: speaker profiles (add a speaker)", async ({ page }, info) => {
  const name = `מרצה בדיקה ${unique(info)}`;
  await page.goto("/admin/speaker-profiles");
  await expect(page.getByTestId("admin-speaker-profiles")).toBeVisible();
  await expect(page.getByTestId("speaker-flyer").first()).toBeAttached(); // read a flyer to fill the form
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "הוספה" }) }).first();
  await add.locator('input[name="name_he"]').fill(name);
  await add.locator('input[name="name_en"]').fill(`Test speaker ${unique(info)}`);
  await add.locator('input[name="slug"]').fill(`test-speaker-${unique(info)}`.toLowerCase());
  await add.getByRole("button", { name: "הוספה" }).click();
  await expect(page.getByTestId("admin-speaker-profiles")).toContainText(name);
  await shot(page, info, "admin-speakers");
});

test("feature: manage club members (add by name and email, then remove)", async ({ page }, info) => {
  const email = `new-${unique(info)}@example.test`;
  const name = `חבר חדש ${unique(info)}`;
  await page.goto("/admin/members");
  await expect(page.getByTestId("member-row").first()).toBeVisible();
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "הוספה" }) }).first();
  await add.locator('input[name="full_name"]').fill(name);
  await add.locator('input[name="email"]').fill(email);
  await add.getByRole("button", { name: "הוספה" }).click();
  const row = page.getByTestId("member-row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await shot(page, info, "admin-members");
  page.on("dialog", (d) => d.accept());
  await row.locator("summary").click(); // each member opens like a drawer
  await row.getByRole("button", { name: "הסרה" }).last().click();
  await expect(page.getByTestId("member-row").filter({ hasText: name })).toHaveCount(0);
});

test("feature: import attendance from a Luma CSV (preview, then save) and see it in the season table", async ({ page, context }, info) => {
  await signIn(context, "founder2"); // the attendance editor (DECISIONS 13.12): the other founder only looks (attendance-editor.spec.ts)
  const w = await who();
  const csv = [
    "name,email,approval_status,checked_in_at",
    `${w.personas.member.name},${w.personas.member.email},approved,2026-12-02T16:05:00Z`,
    `${w.personas.member2.name},${w.personas.member2.email},approved,`,
    "אורח מבחוץ,outside-guest@example.test,approved,2026-12-02T16:10:00Z",
  ].join("\n");
  await page.goto("/admin/events");
  await page.getByTestId("admin-events").locator("li").filter({ hasText: "יזמות וטכנולוגיה" }).first().getByRole("link", { name: "עריכה" }).click();
  await page.getByTestId("attendance-file").setInputFiles({ name: "luma.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  const preview = page.getByTestId("attendance-preview");
  await expect(preview).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("preview-checked-in")).toContainText(/אחד|1/);
  await expect(page.getByTestId("preview-guests")).toBeVisible();
  await shot(page, info, "attendance-preview");
  await page.getByTestId("attendance-save").click();
  await expect(page.getByTestId("attendance-counts")).toBeVisible({ timeout: 15_000 });
  await page.goto("/admin/attendance");
  await expect(page.getByTestId("attendance-grid")).toBeVisible();
  await expect(page.getByTestId("attendance-row").filter({ hasText: w.personas.member.name })).toBeVisible();
  await expect(page.getByTestId("attendance-export")).toBeVisible();
  await shot(page, info, "attendance-grid");
});

test("feature: one member's attendance history", async ({ page }) => {
  const w = await who();
  await page.goto("/admin/attendance");
  await page.getByTestId("attendance-row").filter({ hasText: w.personas.member.name }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/admin\/attendance\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("member-rate")).toBeVisible();
  await expect(page.getByTestId("member-history")).toBeVisible();
});

test("feature: content and files (upload a PDF, hide it, show it, delete it)", async ({ page }, info) => {
  const w = await who();
  await page.goto("/admin/content");
  await expect(page.getByTestId("admin-content")).toBeVisible();
  await page.getByTestId("content-event").filter({ hasText: "Zero to Hero 2" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/content/${w.event}$`));
  const title = `סיכום בדיקה ${unique(info)}`;
  await page.locator('input[type="file"]').first().setInputFiles({ name: "test-summary.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await page.locator('input[name="title"]').first().fill(title);
  await page.getByRole("button", { name: /^העלאה$/ }).click();
  page.on("dialog", (d) => d.accept());
  const row = page.getByTestId("event-file").filter({ hasText: title });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await shot(page, info, "admin-files");
  await row.getByRole("button", { name: /^הסתרה$/ }).click();
  await expect(row).toContainText("מוסתר");
  await row.getByRole("button", { name: /^הצגה$/ }).click();
  await expect(row).toContainText("מוצג");
  await row.getByRole("button", { name: "מחיקה" }).click();
  await expect(page.getByTestId("event-file").filter({ hasText: title })).toHaveCount(0);
});
