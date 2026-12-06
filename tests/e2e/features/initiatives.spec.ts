import { test, expect } from "@playwright/test";
import { expectNoOverflow, forProject, shot, signIn, who } from "./helpers";

// Initiatives (יוזמות): what the club asks for and what members start. Titles: "feature: <name>".
test.beforeEach(async ({ context }) => {
  await signIn(context, "member");
});

test("feature: initiatives list with its filters (all, club, members', mine)", async ({ page }, info) => {
  await page.goto("/initiatives");
  await expect(page.getByTestId("kind-club").first()).toBeVisible();
  await expect(page.getByText("האקתון AI של המועדון")).toBeVisible();
  await expect(page.getByText("קבוצת לימוד: Deep Learning")).toBeVisible();
  await page.getByTestId("filter-club").click();
  await expect(page.getByText("האקתון AI של המועדון")).toBeVisible();
  await expect(page.getByText("קבוצת לימוד: Deep Learning")).toHaveCount(0);
  await page.getByTestId("filter-member").click();
  await expect(page.getByText("קבוצת לימוד: Deep Learning")).toBeVisible();
  await page.getByTestId("filter-mine").click();
  await expect(page.getByTestId("my-proposal").first()).toBeVisible();
  await expectNoOverflow(page);
  await shot(page, info, "initiatives-mine");
});

test("feature: join an initiative, see who is in, and leave", async ({ page }, info) => {
  const w = await who();
  await page.goto(`/initiatives/${w.initiatives.memberInit}`);
  await expect(page.getByTestId("initiative")).toContainText("קבוצת לימוד: Deep Learning");
  await page.getByTestId("join").click();
  await expect(page.getByTestId("youre-in")).toBeVisible();
  await expect(page.getByTestId("who-is-in")).toContainText(w.personas.member.name); // every member sees who is in, by name
  await shot(page, info, "initiative-joined");
  await page.getByTestId("leave").click();
  await expect(page.getByTestId("join")).toBeVisible();
  await expect(page.getByTestId("who-is-in")).not.toContainText(w.personas.member.name);
});

test("feature: propose an initiative (waits for an admin, shows under Mine)", async ({ page }, info) => {
  const title = `יוזמה מהבדיקה ${info.project.name}`;
  await page.goto("/initiatives");
  await page.getByTestId("propose").click();
  await expect(page).toHaveURL(/\/initiatives\/new$/);
  await page.locator('input[name="title"]').fill(title);
  await page.locator('textarea[name="summary"]').fill("נפגשים לשעתיים, מביאים מחשב ופרויקט.");
  await page.locator('input[name="when"]').fill("שישי בבוקר");
  await page.locator('input[name="spots"]').fill("8");
  await shot(page, info, "initiative-form");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/filter=mine/);
  await expect(page.getByTestId("sent-note")).toBeVisible();
  await expect(page.getByTestId("my-proposal").filter({ hasText: title })).toBeVisible();
});

test("feature: a proposal sent back with a note can be edited and sent again; a waiting one can be withdrawn", async ({ page }, info) => {
  const returnedTitle = forProject(info, "מפגש קפה וקוד", "הרצאות בזק של חברים");
  const waitingTitle = forProject(info, "ערב בניית פרויקטי גמר", "סיור במעבדת רובוטיקה");
  await page.goto("/initiatives?filter=mine");
  const returned = page.getByTestId("my-proposal").filter({ hasText: returnedTitle });
  await expect(returned.getByTestId("admin-note")).toContainText("חסר לנו מתי ואיפה");
  await returned.getByTestId("edit").first().click();
  await expect(page).toHaveURL(/\/initiatives\/[0-9a-f-]{36}\/edit$/);
  await page.locator('input[name="when"]').fill("חמישי, 18:00");
  await page.locator('input[name="where"]').fill("הקמפוס");
  await page.getByTestId("submit").click();
  await expect(page).toHaveURL(/filter=mine/);
  await expect(page.getByTestId("my-proposal").filter({ hasText: returnedTitle }).getByTestId("admin-note")).toHaveCount(0);
  // Withdraw the one that is just waiting.
  page.once("dialog", (d) => d.accept());
  const waiting = page.getByTestId("my-proposal").filter({ hasText: waitingTitle });
  await waiting.getByTestId("withdraw").click();
  await expect(page.getByTestId("my-proposal").filter({ hasText: waitingTitle })).toHaveCount(0);
});
