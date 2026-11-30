import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TASK_STATUSES, boardColumns, formatDue, isLate, isTaskStatus, lastKinds, sortTasks, toBoardRow, toCommentRow, toFounderRow, toHistoryRow, type FounderTask } from "../../src/lib/founders";

// Founders' tasks (DECISIONS 30.11). Who sees what is enforced in the database and checked by
// scripts/rls-founders.mjs (db:check). These are the pure board rules and the source guards.

const ROOT = resolve(__dirname, "../..");
const src = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const task = (o: Partial<FounderTask>): FounderTask => ({
  id: o.title ?? "x",
  title: "x",
  status: "todo",
  due_on: null,
  event_id: null,
  created_by: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_by: null,
  updated_at: "2026-11-01T00:00:00Z",
  owners: [],
  comments: 0,
  ...o,
});

test.describe("founders' tasks", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("three statuses; late = a due date before today on a task that isn't done", () => {
    expect([...TASK_STATUSES]).toEqual(["todo", "doing", "done"]);
    expect(isTaskStatus("doing")).toBe(true);
    expect(isTaskStatus("archived")).toBe(false);
    expect(isLate({ due_on: "2026-11-29", status: "todo" }, "2026-11-30")).toBe(true);
    expect(isLate({ due_on: "2026-11-30", status: "doing" }, "2026-11-30")).toBe(false); // due today isn't late
    expect(isLate({ due_on: "2026-11-01", status: "done" }, "2026-11-30")).toBe(false);
    expect(isLate({ due_on: null, status: "todo" }, "2026-11-30")).toBe(false);
  });

  test("a column: late first, then soonest due date, no date last", () => {
    const today = "2026-11-30";
    const list = [
      task({ title: "none" }),
      task({ title: "dec10", due_on: "2026-12-10" }),
      task({ title: "late", due_on: "2026-11-20" }),
      task({ title: "dec03", due_on: "2026-12-03" }),
    ];
    expect(sortTasks(list, today).map((t) => t.title)).toEqual(["late", "dec03", "dec10", "none"]);
    const cols = boardColumns([...list, task({ title: "d", status: "done" }), task({ title: "p", status: "doing" })], today);
    expect(cols.todo).toHaveLength(4);
    expect(cols.doing.map((t) => t.title)).toEqual(["p"]);
    expect(cols.done.map((t) => t.title)).toEqual(["d"]);
  });

  test("the card's row (the interface agreed with the designer): plain values, no ids it would have to look up", () => {
    const people = new Map([["m1", { member_id: "m1", full_name: "Fay", photo_url: "p1", is_founder: true }]]);
    const photos = new Map([["p1", "https://signed/p1"]]);
    const events = [{ id: "e1", slug: "talk", title_he: "הרצאה", title_en: "Talk", starts_at: "2026-12-02T16:00:00Z" }];
    const t = task({ title: "a", owners: ["m1", "gone"], due_on: "2026-11-01", event_id: "e1", updated_by: "m1", comments: 2 });
    const kinds = lastKinds([
      { id: 3, task_id: "a", task_title: "a", actor_id: "m1", action: "status", detail: {}, at: "" },
      { id: 1, task_id: "a", task_title: "a", actor_id: "m1", action: "created", detail: {}, at: "" },
    ]);
    const row = toBoardRow(t, { people, photos, events, lastKind: kinds, today: "2026-11-30", someone: "?" });
    expect(row).toEqual({
      id: "a",
      title: "a",
      status: "todo",
      owners: [{ id: "m1", name: "Fay", photo: "https://signed/p1" }, { id: "gone", name: "?", photo: null }],
      due_on: "2026-11-01",
      late: true,
      comment_count: 2,
      event: { slug: "talk", title_he: "הרצאה", title_en: "Talk", starts_at: "2026-12-02T16:00:00Z" },
      last_change: { by_name: "Fay", kind: "status", at: "2026-11-01T00:00:00Z" },
    });
  });

  test("comment, founder and history rows: names, dates and labels resolved, no ids to look up", () => {
    const people = new Map([["m1", { member_id: "m1", full_name: "Fay", photo_url: null, is_founder: true }]]);
    const n = { people, photos: new Map<string, string>(), someone: "?" };
    expect(toCommentRow({ id: "c", task_id: "t", author_id: "m1", body: "hi", created_at: "x" }, n)).toEqual({ id: "c", by_id: "m1", by_name: "Fay", by_photo: null, body: "hi", at: "x" });
    expect(toFounderRow(people.get("m1")!, n, "m1")).toEqual({ id: "m1", name: "Fay", photo: null, is_me: true });
    const h = { ...n, events: [], locale: "en" as const, statusLabel: (s: string) => `[${s}]`, anEvent: "an event" };
    const base = { id: 1, task_id: "t", task_title: "T", actor_id: "m1", at: "x" };
    expect(toHistoryRow({ ...base, action: "status", detail: { from: "todo", to: "done" } }, h)).toMatchObject({ by_name: "Fay", kind: "status", to: "[done]", status_to: "done" });
    expect(toHistoryRow({ ...base, action: "due", detail: { to: "2026-12-01" } }, h).to).toBe("1 Dec");
    expect(toHistoryRow({ ...base, action: "due", detail: { to: null } }, h).to).toBeUndefined();
    expect(toHistoryRow({ ...base, action: "event", detail: { to: "e-gone" } }, h).to).toBe("an event");
    expect(toHistoryRow({ ...base, action: "owners", detail: { added: ["m1"], removed: ["zz"] } }, h)).toMatchObject({ added: ["Fay"], removed: ["?"] });
    expect(toHistoryRow({ ...base, task_id: null, action: "founder_added", detail: { member: "m1" } }, h).member).toBe("Fay");
  });

  test("a due date is a calendar day, whatever the viewer's time zone", () => {
    expect(formatDue("2026-12-01", "en")).toBe("1 Dec");
    expect(formatDue("2026-12-01", "he")).toMatch(/^1 בדצמ/);
  });

  test("pages: founders only (404 for anyone else), dynamic, no task name in metadata", () => {
    for (const p of ["src/app/[locale]/founders/page.tsx", "src/app/[locale]/founders/[id]/page.tsx"]) {
      const s = src(p);
      expect(s, p).toMatch(/await requireFounder\(/);
      expect(s, p).toMatch(/robots: \{ index: false, follow: false \}/);
      expect(s, p).not.toMatch(/export const revalidate/);
    }
    expect(src("src/app/[locale]/founders/[id]/page.tsx")).toMatch(/return \{ title: t\("metaTitle"\)/);
    const viewer = src("src/lib/auth/viewer.ts");
    expect(viewer).toMatch(/export async function requireFounder[\s\S]*?await getAdminAccess\(\)[\s\S]*?notFound\(\)/);
    expect(viewer).toMatch(/rpc\("my_admin_access"\)/);
  });

  test("actions: each checks the caller is a founder and writes only through the logged RPCs", () => {
    const a = src("src/app/[locale]/founders/actions.ts");
    const fns = a.match(/export async function \w+/g) ?? [];
    expect(fns.length).toBe(8);
    expect((a.match(/await founderClient\(\)/g) ?? []).length).toBe(fns.length);
    expect(a).not.toMatch(/\.from\(/); // never a table write
    for (const r of ["founder_create_task", "founder_update_task", "founder_set_status", "founder_delete_task", "founder_add_comment", "founder_delete_comment", "founder_set_founder"]) {
      expect(a).toContain(`rpc("${r}"`);
    }
    // Only founders add or remove founders, from inside the tab: management has no founder tools.
    for (const p of ["src/app/[locale]/admin/members/actions.ts", "src/app/[locale]/admin/members/page.tsx"]) {
      expect(src(p), p).not.toMatch(/founder/i);
    }
  });

  test("the header's link: asked of the database, only about the caller; not every admin", () => {
    const action = src("src/components/site/admin-nav-action.ts");
    expect(action).toMatch(/export async function viewerIsFounder\(\): Promise<boolean>/);
    expect(action).toMatch(/return \(await getAdminAccess\(\)\)\.board;/);
    const nav = src("src/components/site/member-nav.tsx");
    expect(nav).toMatch(/if \(!founder\) return null;/);
    expect(nav).toMatch(/setFounder\(yes === true\)/);
  });

  test("migration: RLS on, reads for founders only, no write grants, every write an RPC", () => {
    const sql = src("supabase/migrations/20261130120000_founder_tasks.sql").replace(/--.*$/gm, "");
    for (const tbl of ["founders", "founder_tasks", "founder_task_owners", "founder_task_comments", "founder_activity"]) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${tbl}\\s+enable row level security`));
    }
    expect(sql).not.toMatch(/grant (insert|update|delete|all)/i);
    expect(sql).not.toMatch(/for (insert|update|delete|all) to/i);
    expect(sql).not.toMatch(/to anon/);
    expect((sql.match(/security definer/g) ?? []).length).toBe((sql.match(/set search_path = ''/g) ?? []).length);
  });

  test("messages in both languages, same keys", () => {
    const he = JSON.parse(src("messages/he.json"));
    const en = JSON.parse(src("messages/en.json"));
    expect(Object.keys(he.founders).sort()).toEqual(Object.keys(en.founders).sort());
    for (const k of ["foundersTitle", "addFounder", "removeFounder", "errorLastFounder"]) expect(typeof he.founders[k]).toBe("string");
  });
});
