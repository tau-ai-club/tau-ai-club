import { TIME_ZONE } from "@/i18n/routing";
import type { BoardTask, TaskStatus } from "./types";

/** Today in Israel as "YYYY-MM-DD", whatever the viewer's or server's time zone. */
export function israelToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "YYYY-MM-DD" plus n days, as "YYYY-MM-DD" (calendar days, no time zone involved). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Late: not done, and the due day has passed (due today is not late yet). The page's precomputed
 * `late` wins, except after a move to done on the board.
 */
export const isLate = (t: Pick<BoardTask, "status" | "due_on" | "late">, today: string) =>
  t.status !== "done" && (typeof t.late === "boolean" ? t.late : !!t.due_on && t.due_on < today);

/** "2026-12-02" → "02.12" (the site's short date; a day, so no time zone). */
export const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export type BoardFilter = "all" | "mine" | "late";

export function filterTasks<T extends BoardTask>(tasks: readonly T[], filter: BoardFilter, meId: string, today: string): T[] {
  if (filter === "mine") return tasks.filter((t) => t.owners.some((o) => o.id === meId));
  if (filter === "late") return tasks.filter((t) => isLate(t, today));
  return [...tasks];
}

/**
 * One column's order. Open columns: late first, then by due day (no day last), then by title.
 * Done: the most recently changed first, so "done" can show only the last few.
 */
export function sortColumn<T extends BoardTask>(tasks: readonly T[], status: TaskStatus, today: string): T[] {
  const list = tasks.filter((t) => t.status === status);
  if (status === "done") return list.sort((a, b) => (b.last_change?.at ?? "").localeCompare(a.last_change?.at ?? ""));
  return list.sort(
    (a, b) =>
      Number(isLate(b, today)) - Number(isLate(a, today)) ||
      (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") ||
      a.title.localeCompare(b.title, "he"),
  );
}

/** How many days ago an ISO moment was, in Israel calendar days (0 = today). */
export function daysAgo(iso: string, now: Date = new Date()): number {
  const a = israelToday(new Date(iso)), b = israelToday(now);
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** "היום" / "אתמול" / "לפני 3 ימים" (or the date after a week), in the page's language. */
export function whenLabel(iso: string, locale: string, now: Date = new Date()): string {
  const n = daysAgo(iso, now);
  if (n >= 0 && n < 7) return new Intl.RelativeTimeFormat(locale === "en" ? "en" : "he", { numeric: "auto" }).format(-n, "day");
  return shortDay(israelToday(new Date(iso)));
}

/** A stable tone (1–4) per person, so the same founder always has the same square. */
export function toneOf(id: string): 1 | 2 | 3 | 4 {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ((h % 4) + 1) as 1 | 2 | 3 | 4;
}

/** First letter of a name, for the owner square. */
export const initialOf = (name: string) => [...name.trim()][0] ?? "?";
