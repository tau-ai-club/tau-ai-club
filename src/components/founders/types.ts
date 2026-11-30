/**
 * The founders' task board (DECISIONS 30.11, look A): the shapes the UI reads. The builder's query
 * and actions map the database onto these; the components never fetch anything themselves.
 * Plain data only, so the page (a server component) can pass it to the client board.
 */
import type { ComponentType, ReactNode } from "react";

/** The link component: the page passes the locale-aware Link (index.tsx); tests pass "a". */
export type LinkLike = "a" | ComponentType<{ href: string; className?: string; "aria-label"?: string; "data-testid"?: string; children?: ReactNode }>;

export type TaskStatus = "todo" | "doing" | "done";
export const STATUSES: readonly TaskStatus[] = ["todo", "doing", "done"];

export type Founder = { id: string; name: string };

/** The optional link to a club event. `starts_at` is ISO; shown as a short date in Israel time. */
export type TaskEventRef = { id: string; slug: string; title_he: string; title_en: string; starts_at: string };

export type ChangeKind = "created" | "status" | "owners" | "due" | "event" | "title" | "comment";
/** One line of history ("who changed what"). `to` is the new status for kind "status". */
export type TaskChange = { by_name: string; kind: ChangeKind; at: string; to?: TaskStatus | null };

export type BoardTask = {
  id: string;
  title: string;
  status: TaskStatus;
  owners: Founder[];
  /** "YYYY-MM-DD" (a day, no time), or null for no due date. */
  due_on: string | null;
  comment_count: number;
  event?: TaskEventRef | null;
  last_change?: TaskChange | null;
};

export type TaskComment = { id: string; by_name: string; body: string; at: string };

/** A server action's answer: nothing on success, or a message key to show. */
export type ActionResult = { error?: string } | void;
