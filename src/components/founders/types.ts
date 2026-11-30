/**
 * The founders' tab (DECISIONS 30.11, look A): the shapes the UI reads. The builder's
 * src/lib/founders.ts builds them (toBoardRow, toCommentRow, toHistoryRow, toFounderRow, toChoiceRow)
 * with names, photos, dates and labels already resolved; the components never fetch anything.
 * Every action is the site's FormAction: (prev, FormData) => { ok, message }.
 */
import type { ComponentType, ReactNode } from "react";
export type { ActionState, FormAction } from "@/components/admin/action-form";

/** The link component: the page passes the locale-aware Link (index.tsx); tests pass "a". */
export type LinkLike = "a" | ComponentType<{ href: string; className?: string; "aria-label"?: string; "data-testid"?: string; children?: ReactNode }>;

export type TaskStatus = "todo" | "doing" | "done";
export const STATUSES: readonly TaskStatus[] = ["todo", "doing", "done"];

/** A founder as an owner or author. `photo` is a short-lived signed URL, or null for initials. */
export type Founder = { id: string; name: string; photo?: string | null };

/** The optional link to a club event (`starts_at` ISO; shown as a short date in Israel time). */
export type TaskEventRef = { slug: string; title_he: string; title_en: string; starts_at: string };
/** An event the form can link to. */
export type EventChoice = TaskEventRef & { id: string };

export type HistoryKind = "created" | "renamed" | "status" | "due" | "owners" | "event" | "deleted" | "founder_added" | "founder_removed";

export type BoardTask = {
  id: string;
  title: string;
  status: TaskStatus;
  owners: Founder[];
  /** "YYYY-MM-DD" (a day, no time), or null for no due date. */
  due_on: string | null;
  /** Computed in Israel time by the page. When missing, the board computes it from `today`. */
  late?: boolean;
  comment_count: number;
  event?: TaskEventRef | null;
  /** Who touched it last. `to` is set only by the board itself, after a move. */
  last_change?: { by_name: string; kind: HistoryKind; at: string; to?: TaskStatus } | null;
};

/** One line of history, ready to show (`to` is already a label: a name, a date, a status, an event). */
export type HistoryRow = {
  id: number;
  by_name: string;
  kind: HistoryKind;
  at: string;
  task_id: string | null;
  task_title: string | null;
  to?: string;
  status_to?: TaskStatus;
  added?: string[];
  removed?: string[];
  member?: string;
};

export type CommentRow = { id: string; by_id: string | null; by_name: string; by_photo: string | null; body: string; at: string };
export type FounderRow = { id: string; name: string; photo: string | null; is_me: boolean };
/** A member who can be added as a founder. */
export type ChoiceRow = { id: string; name: string };
