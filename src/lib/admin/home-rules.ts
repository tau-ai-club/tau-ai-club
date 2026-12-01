// The pure rules of the management home (DECISIONS 01.12, idea 4 "squares"): no I/O, so the specs
// and client components can import them. The loader is ./home.

import { isLate, sortTasks, type FounderTask, type TaskStatus } from "@/lib/founders";

/** Sessions each member must attend in a season (DECISIONS 30.11: "6 is a setting"). */
export const MIN_SESSIONS = 6;

/**
 * Where a member stands against the rule of 6:
 * - reached: already 6 or more;
 * - cannot: even attending every session left won't get there;
 * - close: they can still make it, but may miss at most one more;
 * - on_track: anything else.
 */
export type Standing = "reached" | "on_track" | "close" | "cannot";
export function standing(attended: number, left: number, min = MIN_SESSIONS): Standing {
  if (attended >= min) return "reached";
  const spare = attended + left - min;
  if (spare < 0) return "cannot";
  if (spare <= 1) return "close";
  return "on_track";
}

/** One square of the next lecture's bar: one of its tasks. Late is said in words where it shows. */
export type LectureSquare = { id: string; title: string; status: TaskStatus; late: boolean; owners: string[] };
export function lectureSquares(tasks: readonly FounderTask[], eventId: string, today: string): LectureSquare[] {
  const rank = (s: LectureSquare) => (s.status === "done" ? 0 : s.status === "doing" ? 1 : 2);
  return tasks
    .filter((t) => t.event_id === eventId)
    .map((t) => ({ id: t.id, title: t.title, status: t.status, late: isLate(t, today), owners: t.owners }))
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

/** "My tasks": what isn't done and is mine, late first, then by due date (the board's own order). */
export const myOpenTasks = (tasks: readonly FounderTask[], meId: string, today: string) =>
  sortTasks(tasks.filter((t) => t.status !== "done" && t.owners.includes(meId)), today);

/** For the site owner instead: every late task, whoever owns it. */
export const lateTasks = (tasks: readonly FounderTask[], today: string) => sortTasks(tasks.filter((t) => isLate(t, today)), today);

export type MemberSquare = { id: string; name: string; attended: number; left: number; standing: Standing };
