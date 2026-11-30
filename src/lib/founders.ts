// Founders' tasks (DECISIONS 30.11): types, pure helpers and reads. The database decides who sees
// anything (RLS: founders only, supabase/migrations/20261130120000_founder_tasks.sql); these reads
// return nothing for anyone else.
import type { SupabaseClient } from "@supabase/supabase-js";
import { TIME_ZONE } from "@/i18n/routing";

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const isTaskStatus = (v: unknown): v is TaskStatus => TASK_STATUSES.includes(v as TaskStatus);

export type FounderTask = {
  id: string;
  title: string;
  status: TaskStatus;
  due_on: string | null;
  event_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_by: string | null;
  updated_at: string;
  owners: string[];
  comments: number;
};

export type FounderPerson = { member_id: string; full_name: string; photo_url: string | null; is_founder: boolean };

export type ActivityAction = "created" | "renamed" | "status" | "due" | "owners" | "event" | "deleted" | "founder_added" | "founder_removed";
export type Activity = {
  id: number;
  task_id: string | null;
  task_title: string | null;
  actor_id: string | null;
  action: ActivityAction;
  detail: Record<string, unknown>;
  at: string;
};

export type TaskComment = { id: string; task_id: string; author_id: string | null; body: string; created_at: string };

export type TaskEvent = { id: string; slug: string; title_he: string; title_en: string; starts_at: string };

/** Late: a due date before today (Israel), on a task that isn't done. */
export const isLate = (t: Pick<FounderTask, "due_on" | "status">, today: string) => t.status !== "done" && !!t.due_on && t.due_on < today;

/**
 * The board's order inside a column: late first, then by due date (soonest first; no date last),
 * then the most recently changed.
 */
export function sortTasks(tasks: FounderTask[], today: string): FounderTask[] {
  return [...tasks].sort((a, b) => {
    const late = Number(isLate(b, today)) - Number(isLate(a, today));
    if (late) return late;
    if (a.due_on !== b.due_on) {
      if (!a.due_on) return 1;
      if (!b.due_on) return -1;
      return a.due_on < b.due_on ? -1 : 1;
    }
    return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0;
  });
}

/** The columns, in order, each sorted. */
export function boardColumns(tasks: FounderTask[], today: string): Record<TaskStatus, FounderTask[]> {
  const cols = { todo: [], doing: [], done: [] } as Record<TaskStatus, FounderTask[]>;
  for (const t of sortTasks(tasks, today)) cols[t.status].push(t);
  return cols;
}

type TaskRow = Omit<FounderTask, "owners" | "comments"> & {
  founder_task_owners: { member_id: string }[] | null;
  founder_task_comments: { count: number }[] | null;
};
const TASK_SELECT =
  "id, title, status, due_on, event_id, created_by, created_at, updated_by, updated_at, founder_task_owners ( member_id ), founder_task_comments ( count )";
const toTask = (r: TaskRow): FounderTask => {
  const { founder_task_owners, founder_task_comments, ...rest } = r;
  return {
    ...rest,
    owners: (founder_task_owners ?? []).map((o) => o.member_id),
    comments: founder_task_comments?.[0]?.count ?? 0,
  };
};

/** Is the caller a founder? Asked of the database, never of a cookie. */
export async function callerIsFounder(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_founder");
  return !error && data === true;
}

export async function getTasks(supabase: SupabaseClient): Promise<FounderTask[] | null> {
  const { data, error } = await supabase.from("founder_tasks").select(TASK_SELECT).order("created_at");
  return error ? null : ((data ?? []) as unknown as TaskRow[]).map(toTask);
}

export async function getTask(supabase: SupabaseClient, id: string): Promise<FounderTask | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabase.from("founder_tasks").select(TASK_SELECT).eq("id", id).maybeSingle();
  return data ? toTask(data as unknown as TaskRow) : null;
}

export async function getFounderPeople(supabase: SupabaseClient): Promise<FounderPerson[]> {
  const { data } = await supabase.rpc("founder_people");
  return (data ?? []) as FounderPerson[];
}

export async function getActivity(supabase: SupabaseClient, opts: { taskId?: string; limit?: number } = {}): Promise<Activity[]> {
  let q = supabase.from("founder_activity").select("id, task_id, task_title, actor_id, action, detail, at");
  if (opts.taskId) q = q.eq("task_id", opts.taskId);
  const { data } = await q.order("id", { ascending: false }).limit(opts.limit ?? 50);
  return (data ?? []) as Activity[];
}

export async function getComments(supabase: SupabaseClient, taskId: string): Promise<TaskComment[]> {
  const { data } = await supabase
    .from("founder_task_comments")
    .select("id, task_id, author_id, body, created_at")
    .eq("task_id", taskId)
    .order("created_at");
  return (data ?? []) as TaskComment[];
}

/** Events a task can link to (what RLS lets the caller see: published ones, or all for an admin). */
export async function getTaskEvents(supabase: SupabaseClient): Promise<TaskEvent[]> {
  const { data } = await supabase.from("events").select("id, slug, title_he, title_en, starts_at").order("starts_at");
  return (data ?? []) as TaskEvent[];
}

/** A due date ("YYYY-MM-DD", a calendar day) as "1 בדצמ׳" / "Dec 1". */
export function formatDue(day: string, locale: "he" | "en"): string {
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** When something changed, in Israel time: "30 בנוב׳, 14:05" / "30 Nov, 14:05". */
export function formatWhen(iso: string, locale: "he" | "en"): string {
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

/** Active members a founder can add (names only). Founders only. */
export async function getMemberChoices(supabase: SupabaseClient): Promise<{ member_id: string; full_name: string }[]> {
  const { data } = await supabase.rpc("founder_member_choices");
  return (data ?? []) as { member_id: string; full_name: string }[];
}

/**
 * What a card gets (agreed with the designer, 30.11): plain values, nothing to fetch. owners carry a
 * signed photo URL or null; late is computed in Israel time; last_change is who touched it last.
 */
export type BoardRow = {
  id: string;
  title: string;
  status: TaskStatus;
  owners: { id: string; name: string; photo: string | null }[];
  due_on: string | null;
  late: boolean;
  comment_count: number;
  event?: { slug: string; title_he: string; title_en: string; starts_at: string };
  last_change?: { by_name: string; kind: ActivityAction; at: string };
};

export function toBoardRow(
  t: FounderTask,
  ctx: { people: Map<string, FounderPerson>; photos: Map<string, string>; events: TaskEvent[]; lastKind: Map<string, ActivityAction>; today: string; someone: string },
): BoardRow {
  const name = (id: string | null) => (id ? (ctx.people.get(id)?.full_name ?? ctx.someone) : ctx.someone);
  const e = t.event_id ? ctx.events.find((x) => x.id === t.event_id) : undefined;
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    owners: t.owners.map((id) => {
      const p = ctx.people.get(id);
      return { id, name: name(id), photo: p?.photo_url ? (ctx.photos.get(p.photo_url) ?? null) : null };
    }),
    due_on: t.due_on,
    late: isLate(t, ctx.today),
    comment_count: t.comments,
    ...(e ? { event: { slug: e.slug, title_he: e.title_he, title_en: e.title_en, starts_at: e.starts_at } } : {}),
    last_change: { by_name: name(t.updated_by), kind: ctx.lastKind.get(t.id) ?? "created", at: t.updated_at },
  };
}

/** The latest history entry's kind for each task, from a newest-first list. */
export function lastKinds(activity: Activity[]): Map<string, ActivityAction> {
  const out = new Map<string, ActivityAction>();
  for (const a of activity) if (a.task_id && !out.has(a.task_id)) out.set(a.task_id, a.action);
  return out;
}
