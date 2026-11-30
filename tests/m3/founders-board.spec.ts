import { expect, test, type Page } from "@playwright/test";
import { createElement, type FC, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en.json";
import he from "../../messages/he.json";
import { TaskBoard } from "../../src/components/founders/task-board";
import { TaskForm } from "../../src/components/founders/task-form";
import { TaskThread } from "../../src/components/founders/task-thread";
import { FoundersPanel } from "../../src/components/founders/founders-panel";
import { addDays, filterTasks, isLate, sortColumn, whenLabel } from "../../src/components/founders/logic";
import type { BoardTask, Founder, FormAction, HistoryRow } from "../../src/components/founders/types";

// The founders' task board (DECISIONS 30.11). The board needs a signed-in founder, which this
// suite has no Supabase for, so the components are rendered on their own (server HTML, the
// first paint) and placed into a real page of the production build, with its scripts blocked, as
// in file-tiles.spec.ts. Names are fake. The status menu's clicks and keys are covered on the
// real route once it exists.

const TODAY = "2026-11-30";
const NOW = new Date("2026-11-30T12:00:00+02:00");
const F: Founder[] = [
  { id: "f-noa", name: "נועה" },
  { id: "f-itai", name: "איתי" },
  { id: "f-maya", name: "מאיה" },
  { id: "f-dan", name: "דניאל" },
];
const [noa, itai, maya, dan] = F;
const EV = { id: "e3", slug: "zero-to-hero-3", title_he: "Zero to Hero 3", title_en: "Zero to Hero 3", starts_at: "2026-12-03T18:00:00+02:00" };
const at = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

const TASKS: BoardTask[] = [
  { id: "t1", title: "לבדוק הצעת חסות", status: "todo", owners: [itai], due_on: null, comment_count: 1, last_change: { by_name: "מאיה", kind: "renamed", at: at(7) } },
  { id: "t2", title: "לסגור חדר לאירוע הסיום", status: "todo", owners: [maya], due_on: "2026-11-28", comment_count: 5, last_change: { by_name: "נועה", kind: "due", at: at(1) } },
  { id: "t3", title: "לנסח פוסט לאינסטגרם על הערב הקודם", status: "todo", owners: [dan], due_on: "2026-12-02", comment_count: 0, event: EV, last_change: { by_name: "דניאל", kind: "created", at: at(0) } },
  { id: "t4", title: "רשימת משתתפים לערב הפתיחה של הסמסטר", status: "doing", owners: [noa, maya, dan], due_on: "2026-11-29", comment_count: 7, last_change: { by_name: "מאיה", kind: "status", to: "doing", at: at(1) } },
  { id: "t5", title: "Averyveryverylongtasknamewithnospacesatallanywhere2026", status: "doing", owners: [itai], due_on: TODAY, comment_count: 3, event: EV },
  { id: "t6", title: "להעלות את סיכום הרצאה 2", status: "done", owners: [itai], due_on: "2026-11-20", comment_count: 4, last_change: { by_name: "איתי", kind: "status", to: "done", at: at(1) } },
  { id: "t7", title: "לשלוח תודה למרצה", status: "done", owners: [maya], due_on: null, comment_count: 1, last_change: { by_name: "מאיה", kind: "status", to: "done", at: at(3) } },
  { id: "t8", title: "להזמין פיצות", status: "done", owners: [dan], due_on: null, comment_count: 0, last_change: { by_name: "דניאל", kind: "status", to: "done", at: at(9) } },
  { id: "t9", title: "לעדכן את עמוד המרצים", status: "done", owners: [noa], due_on: null, comment_count: 0, last_change: { by_name: "נועה", kind: "status", to: "done", at: at(12) } },
];

function wrap(locale: "he" | "en", node: ReactNode) {
  // (Cast: the provider types `children` as a required prop; createElement passes it as an argument.)
  const Provider = NextIntlClientProvider as unknown as FC<Record<string, unknown>>;
  return renderToStaticMarkup(createElement(Provider, { locale, messages: locale === "he" ? he : en, timeZone: "Asia/Jerusalem", now: NOW }, node));
}
const ok: FormAction = async () => ({ ok: true, message: "" });
const FEED: HistoryRow[] = [
  { id: 3, by_name: "מאיה", kind: "status", at: at(0), task_id: "t4", task_title: "רשימת משתתפים לערב הפתיחה של הסמסטר", status_to: "doing" },
  { id: 2, by_name: "נועה", kind: "owners", at: at(1), task_id: "t2", task_title: "לסגור חדר לאירוע הסיום", added: ["מאיה"] },
  { id: 1, by_name: "דניאל", kind: "deleted", at: at(2), task_id: null, task_title: "משימה ישנה" },
  { id: 0, by_name: "נועה", kind: "founder_added", at: at(3), task_id: null, task_title: null, member: "דניאל" },
];

async function place(page: Page, locale: "he" | "en", html: string) {
  await page.route("**/*", (r) => (r.request().resourceType() === "script" ? r.abort() : r.continue()));
  await page.goto(locale === "he" ? "/" : "/en");
  await expect(page.locator("main")).toBeAttached();
  await page.evaluate((h) => {
    document.querySelector("main")!.innerHTML = `<div style="max-width:80rem;margin:auto;padding:2rem 1rem">${h}</div>`;
  }, html);
}
/** Screenshots for the design notes, only when SHOT_DIR is set by hand. */
async function shot(page: Page, name: string, w: number) {
  if (!process.env.SHOT_DIR) return;
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}-${w}.png`, fullPage: true });
}
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("logic", () => {
  test("late, order, filters, labels", () => {
    expect(isLate({ status: "todo", due_on: "2026-11-29" }, TODAY)).toBe(true);
    expect(isLate({ status: "todo", due_on: TODAY }, TODAY)).toBe(false); // due today is not late yet
    expect(isLate({ status: "done", due_on: "2026-11-01" }, TODAY)).toBe(false);
    expect(isLate({ status: "doing", due_on: null }, TODAY)).toBe(false);
    // Late first, then by due day, no date last.
    expect(sortColumn(TASKS, "todo", TODAY).map((x) => x.id)).toEqual(["t2", "t3", "t1"]);
    // Done: the most recently changed first.
    expect(sortColumn(TASKS, "done", TODAY).map((x) => x.id)).toEqual(["t6", "t7", "t8", "t9"]);
    expect(filterTasks(TASKS, "mine", "f-maya", TODAY).map((x) => x.id)).toEqual(["t2", "t4", "t7"]);
    expect(filterTasks(TASKS, "late", "f-maya", TODAY).map((x) => x.id)).toEqual(["t2", "t4"]);
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(whenLabel(at(0), "he", NOW)).toBe("היום");
    expect(whenLabel(at(1), "he", NOW)).toBe("אתמול");
    expect(whenLabel(at(1), "en", NOW)).toBe("yesterday");
    expect(whenLabel(at(12), "he", NOW)).toBe("18.11");
  });
});

for (const locale of ["he", "en"] as const) {
  test(`${locale}: the board: three columns (stacked on a phone), cards that say what they are, no sideways scroll`, async ({ page }, info) => {
    const he_ = locale === "he";
    await place(page, locale, wrap(locale, createElement(TaskBoard, { tasks: TASKS, me: maya, today: TODAY, locale, basePath: "/founders", moveTask: ok, activity: FEED, LinkAs: "a" })));
    const board = page.getByTestId("task-board");
    const cols = ["todo", "doing", "done"].map((s) => board.getByTestId(`column-${s}`));

    // Each column: its name, its count, and its cards in order.
    await expect(cols[0].getByRole("heading", { level: 2 })).toHaveText(he_ ? "לעשות" : "To do");
    await expect(cols[0].getByTestId("task-card")).toHaveCount(3);
    await expect(cols[1].getByTestId("task-card")).toHaveCount(2);
    // Done shows the last two, then "2 more".
    await expect(cols[2].getByTestId("task-card")).toHaveCount(2);
    await expect(cols[2].getByRole("button", { name: he_ ? "עוד 2 שבוצעו" : "2 more done" })).toBeVisible();

    // Late: said in words, plus the red edge; the late card is first in its column.
    const first = cols[0].getByTestId("task-card").first();
    await expect(first).toHaveAttribute("data-late", "true");
    await expect(first).toContainText(he_ ? "באיחור" : "Late");
    await expect(first.getByRole("link")).toHaveText("לסגור חדר לאירוע הסיום");
    await expect(first.getByRole("link")).toHaveAttribute("href", /\/founders\/t2$/);
    // Every owner's name is there for a screen reader, even when only squares show.
    await expect(cols[1].getByTestId("task-card").first()).toContainText("נועה, מאיה, דניאל");
    // The status button names the status and the task.
    await expect(first.getByTestId("status-button")).toHaveAccessibleName(he_ ? "סטטוס: לעשות. לשינוי הסטטוס של לסגור חדר לאירוע הסיום" : "Status: To do. Change the status of לסגור חדר לאירוע הסיום");
    // The event chip, with its date.
    await expect(cols[0].getByTestId("task-card").nth(1)).toContainText("Zero to Hero 3 · 03.12");
    // Filters, with the late count.
    await expect(board.getByRole("button", { name: he_ ? "באיחור 2" : "Late 2" })).toHaveAttribute("aria-pressed", "false");

    // Status button: at least 36px tall (a thumb target, with the gap around it).
    const sb = await first.getByTestId("status-button").boundingBox();
    expect(sb!.height).toBeGreaterThanOrEqual(36);

    const boxes = await Promise.all(cols.map((c) => c.boundingBox()));
    if (info.project.name === "mobile") {
      // Stacked, with the jump bar showing the three counts.
      expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height);
      expect(boxes[2]!.y).toBeGreaterThan(boxes[1]!.y + boxes[1]!.height);
      await expect(board.getByRole("navigation", { name: he_ ? "קפיצה לעמודה" : "Jump to a column" })).toBeVisible();
    } else {
      expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(2);
      expect(Math.abs(boxes[1]!.y - boxes[2]!.y)).toBeLessThan(2);
      // Hebrew reads right to left: "to do" is the rightmost column.
      if (he_) expect(boxes[0]!.x).toBeGreaterThan(boxes[2]!.x);
      else expect(boxes[0]!.x).toBeLessThan(boxes[2]!.x);
      await expect(board.getByRole("navigation", { name: he_ ? "קפיצה לעמודה" : "Jump to a column" })).toBeHidden();
    }
    // Recent activity: a line per change, a link to the task unless it was deleted.
    const feed = board.getByTestId("activity-feed");
    await expect(feed.getByRole("listitem")).toHaveCount(4);
    await expect(feed.getByRole("listitem").first()).toContainText(he_ ? "הועברה לבעבודה · מאיה" : "Moved to In progress · מאיה");
    await expect(feed.getByRole("link")).toHaveCount(2);
    await expect(feed.getByRole("listitem").nth(1)).toContainText(he_ ? "נוספו: מאיה" : "Added: מאיה");
    await expect(feed.getByRole("listitem").nth(3)).toContainText(he_ ? "דניאל הצטרף/ה למייסדים" : "דניאל joined the founders");
    // A long name with no spaces stays inside its card.
    const long = cols[1].getByTestId("task-card").nth(1);
    await shot(page, `board-${locale}`, page.viewportSize()!.width);
    const fits = await long.evaluate((card) => {
      const r = card.getBoundingClientRect();
      const h = card.querySelector("h3")!.getBoundingClientRect();
      return h.left >= r.left - 1 && h.right <= r.right + 1;
    });
    expect(fits).toBe(true);
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test(`${locale}: the task form: me first and picked on a new task, real checkboxes and radios, quick dates`, async ({ page }) => {
    const he_ = locale === "he";
    const html = wrap(
      locale,
      createElement(TaskForm, { founders: F, me: maya, events: [EV], today: TODAY, locale, basePath: "/founders", initialStatus: "doing", action: ok, LinkAs: "a" }),
    );
    await place(page, locale, html);
    const form = page.getByTestId("task-form");
    const owners = form.getByRole("group", { name: he_ ? "מי אחראי" : "Who's on it" }).getByRole("checkbox");
    await expect(owners).toHaveCount(4);
    // Me first, labelled as me, and already picked on a new task.
    await expect(owners.first()).toHaveAccessibleName(he_ ? "מאיה (אני)" : "מאיה (me)");
    await expect(owners.first()).toBeChecked();
    await expect(owners.nth(1)).not.toBeChecked();
    // Status radios, starting at the column's status.
    await expect(form.getByRole("radio", { name: he_ ? "בעבודה" : "In progress" })).toBeChecked();
    await expect(form.getByLabel(he_ ? "שם המשימה" : "Task name")).toHaveAttribute("required", "");
    await expect(form.getByRole("button", { name: he_ ? "מחר" : "Tomorrow" })).toBeVisible();
    await expect(form.getByLabel(he_ ? "אירוע מקושר (לא חובה)" : "Linked event (optional)")).toContainText("03.12 · Zero to Hero 3");
    await expect(form.getByRole("button", { name: he_ ? "הוספת המשימה" : "Add the task" })).toBeVisible();
    await shot(page, `task-new-${locale}`, page.viewportSize()!.width);
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test(`${locale}: an opened task: edit form with its owners, comments and history`, async ({ page }) => {
    const he_ = locale === "he";
    const task = TASKS[2];
    const html = wrap(
      locale,
      createElement(
        "div",
        { style: { display: "grid", gap: "1.5rem" } },
        createElement(TaskForm, { task, founders: F, me: maya, events: [EV], today: TODAY, locale, basePath: "/founders", action: ok, deleteAction: ok, lastSaved: task.last_change, LinkAs: "a" }),
        createElement(TaskThread, {
          taskId: task.id,
          meId: maya.id,
          locale,
          addComment: ok,
          deleteComment: ok,
          comments: [
            { id: "c1", by_id: itai.id, by_name: "איתי", by_photo: null, body: "יש לנו 6 תמונות טובות מהערב.", at: at(1) },
            { id: "c2", by_id: dan.id, by_name: "דניאל", by_photo: null, body: "כתבתי טיוטה.\nצריך מישהו שיעבור עליה.", at: at(0) },
            { id: "c3", by_id: maya.id, by_name: "מאיה", by_photo: null, body: "אני עוברת עליה הערב.", at: at(0) },
          ],
          history: [
            { id: 2, by_name: "דניאל", kind: "status", at: at(0), task_id: task.id, task_title: task.title, status_to: "doing" },
            { id: 1, by_name: "דניאל", kind: "created", at: at(2), task_id: task.id, task_title: task.title },
          ],
        }),
      ),
    );
    await place(page, locale, html);
    const owners = page.getByTestId("task-form").getByRole("checkbox");
    // Editing keeps the task's owners: me (מאיה) isn't one here, דניאל is.
    await expect(owners.first()).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: /דניאל/ })).toBeChecked();
    const form = page.getByTestId("task-form");
    await expect(form.getByRole("button", { name: he_ ? "מחיקה" : "Delete" })).toBeVisible();
    // Editing posts task_id (not id), and delete goes back to the board.
    await expect(form.locator('input[name="task_id"]')).toHaveCount(2);
    await expect(form.locator('input[name="back"]')).toHaveValue("1");
    const thread = page.getByTestId("task-thread");
    await expect(thread.getByRole("listitem")).toHaveCount(3);
    // Only my own comment can be deleted.
    await expect(thread.getByRole("button", { name: he_ ? "מחיקה" : "Delete" })).toHaveCount(1);
    await expect(thread.getByRole("listitem").nth(2).getByRole("button", { name: he_ ? "מחיקה" : "Delete" })).toBeVisible();
    await expect(thread.getByLabel(he_ ? "תגובה חדשה" : "New comment")).toHaveAttribute("maxlength", "2000");
    await thread.locator("summary").click();
    await expect(thread.locator("details li").first()).toContainText(he_ ? "הועברה לבעבודה · דניאל" : "Moved to In progress · דניאל");
    await expect(thread).toContainText(he_ ? "רק המייסדים רואים" : "Only the founders see this");
    await expect(thread.getByLabel(he_ ? "תגובה חדשה" : "New comment")).toBeVisible();
    await expect(thread.locator("summary")).toContainText(he_ ? "היסטוריה" : "History");
    await shot(page, `task-${locale}`, page.viewportSize()!.width);
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test(`${locale}: view only (the site owner, DECISIONS 01.12): no add, status, comment or delete controls`, async ({ page }) => {
    const he_ = locale === "he";
    const html = wrap(
      locale,
      createElement(
        "div",
        { style: { display: "grid", gap: "1.5rem" } },
        createElement(TaskBoard, { tasks: TASKS, me: maya, today: TODAY, locale, basePath: "/founders", activity: FEED, readOnly: true, LinkAs: "a" }),
        createElement(TaskThread, {
          taskId: "t3",
          meId: maya.id,
          locale,
          readOnly: true,
          deleteComment: ok,
          comments: [{ id: "c3", by_id: maya.id, by_name: "מאיה", by_photo: null, body: "אני עוברת עליה הערב.", at: at(0) }],
          history: [],
        }),
      ),
    );
    await place(page, locale, html);
    const board = page.getByTestId("task-board");
    await expect(board.getByTestId("read-only")).toHaveText(he_ ? "צפייה בלבד" : "View only");
    await expect(board.getByTestId("new-task")).toHaveCount(0);
    await expect(board.locator('a[href*="/new"]')).toHaveCount(0);
    await expect(board.getByTestId("status-button")).toHaveCount(0);
    // Every visible card still says its status, in words.
    const cards = board.getByTestId("task-card");
    await expect(board.getByTestId("status-label")).toHaveCount(await cards.count());
    await expect(cards.first().getByTestId("status-label")).toHaveText(he_ ? "לעשות" : "To do");
    // Reading stays: filters and opening a task.
    await expect(board.getByRole("button", { name: he_ ? "הכול" : "All" })).toBeVisible();
    await expect(cards.first().getByRole("link")).toHaveAttribute("href", /^\/founders\/t\d$/);
    const thread = page.getByTestId("task-thread");
    await expect(thread.getByRole("listitem")).toHaveCount(1);
    await expect(thread.locator("form")).toHaveCount(0);
    await expect(thread.locator("textarea")).toHaveCount(0);
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test(`${locale}: the founders list: me marked, remove hidden for the last one, add from the members`, async ({ page }) => {
    const he_ = locale === "he";
    const rows = F.map((f) => ({ id: f.id, name: f.name, photo: null, is_me: f.id === maya.id }));
    const choices = [
      { id: "m-yael", name: "יעל" },
      { id: "m-omer", name: "עומר" },
    ];
    await place(
      page,
      locale,
      wrap(
        locale,
        createElement(
          "div",
          { style: { display: "grid", gap: "1.5rem" } },
          createElement(FoundersPanel, { founders: rows, choices, addFounder: ok, removeFounder: ok }),
          createElement("div", { "data-testid": "last" }, createElement(FoundersPanel, { founders: rows.slice(2, 3), choices: [], addFounder: ok, removeFounder: ok })),
        ),
      ),
    );
    const panel = page.getByTestId("founders-panel").first();
    await expect(panel.getByRole("listitem")).toHaveCount(4);
    await expect(panel).toContainText(he_ ? "מאיה (אני)" : "מאיה (me)");
    await expect(panel.getByRole("button", { name: he_ ? "להסיר את דניאל מהמייסדים" : "Remove דניאל from the founders" })).toBeVisible();
    await expect(panel.locator('input[name="member_id"][value="f-dan"]')).toHaveCount(1);
    await expect(panel.getByRole("combobox", { name: he_ ? "חבר/ה מהמחזור" : "Member of the cohort" }).locator("option")).toHaveCount(3);
    // The last founder: no remove button, and the reason in words; nobody left to add.
    const last = page.getByTestId("last");
    await expect(last.getByRole("button")).toHaveCount(0);
    await expect(last).toContainText(he_ ? "אי אפשר להסיר את האחרון/ה" : "the last one can't be removed");
    await expect(last).toContainText(he_ ? "כל החברים כבר מייסדים" : "Every member is already a founder");
    await shot(page, `founders-${locale}`, page.viewportSize()!.width);
    expect(await noSidewaysScroll(page)).toBe(true);
  });
}
