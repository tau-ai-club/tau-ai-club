"use client";

import { useTranslations } from "next-intl";
import { formatShortDate } from "@/lib/event-format";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { lastChangeLine } from "./history";
import { MetaGlyph, StatusIcon } from "./icons";
import { isLate, shortDay } from "./logic";
import { Owners } from "./owner-bits";
import { StatusMenu } from "./status-menu";
import type { BoardTask, LinkLike, TaskStatus } from "./types";

/**
 * One task on the board: name (the link to the task), the optional event chip, a meta row
 * (owners, due date, comments), and a footer with who changed what last and the status button.
 * Late is said in words ("באיחור") and marked by a red start edge, not by colour alone.
 * With no `onMove` (view only) the status is a plain label, not a menu.
 */
export function TaskCard({
  task,
  href,
  today,
  locale,
  onMove,
  pending,
  LinkAs,
}: {
  task: BoardTask;
  href: string;
  today: string;
  locale: Locale;
  onMove?: (s: TaskStatus) => void;
  pending?: boolean;
  LinkAs: LinkLike;
}) {
  const t = useTranslations("foundersBoard");
  const late = isLate(task, today);
  const done = task.status === "done";
  const ev = task.event;

  return (
    <article
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-border-strong bg-bg-raised px-4 pt-4 pb-3 shadow-[var(--highlight-top)] transition-colors has-[a:hover]:border-brand-purple/60",
        late && "border-s-[3px] border-s-destructive",
        pending && "opacity-70",
      )}
      data-testid="task-card"
      data-copy="data"
      data-status={task.status}
      data-late={late || undefined}
    >
      <h3 className="m-0 text-[1.0625rem] leading-snug font-semibold [overflow-wrap:anywhere]">
        {/* The whole card opens the task; the status button sits above this link. */}
        <LinkAs
          href={href}
          className={cn(
            "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-purple",
            done ? "text-fg-muted" : "text-fg",
          )}
        >
          {task.title}
        </LinkAs>
      </h3>

      {ev ? (
        <span className="inline-flex max-w-full items-center gap-1.5 justify-self-start rounded-sm border border-border-accent px-2 py-0.5 text-[0.8125rem] text-brand-purple-soft">
          <MetaGlyph icon="event" />
          <span className="sr-only">{t("event")}: </span>
          <span className="truncate">
            {(locale === "en" ? ev.title_en : ev.title_he) || ev.title_he || ev.title_en} ·{" "}
            <bdi dir="ltr" className="font-mono">
              {formatShortDate(ev.starts_at, locale)}
            </bdi>
          </span>
        </span>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[0.8125rem] text-fg-subtle">
        <Owners owners={task.owners} label={t("owners")} />
        {task.due_on ? (
          late ? (
            <span className="inline-flex items-center gap-1 font-semibold text-destructive">
              <MetaGlyph icon="late" />
              {t("late")} ·{" "}
              <bdi dir="ltr" className="font-mono font-normal">
                {shortDay(task.due_on)}
              </bdi>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <MetaGlyph icon="due" />
              <span className="sr-only">{t("due")}: </span>
              <bdi dir="ltr" className="font-mono">
                {shortDay(task.due_on)}
              </bdi>
            </span>
          )
        ) : done ? null : (
          <span className="inline-flex items-center gap-1">
            <MetaGlyph icon="due" />
            {t("noDue")}
          </span>
        )}
        <span className="inline-flex items-center gap-1" title={t("comments", { count: task.comment_count })}>
          <MetaGlyph icon="comment" />
          <span aria-hidden className="font-mono">
            {task.comment_count}
          </span>
          <span className="sr-only">{t("comments", { count: task.comment_count })}</span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border pt-2.5">
        <span className="min-w-0 truncate text-xs text-fg-faint">{task.last_change ? lastChangeLine(task.last_change, t, locale) : null}</span>
        {onMove ? (
          <StatusMenu status={task.status} taskTitle={task.title} onPick={onMove} disabled={pending} />
        ) : (
          <span className="inline-flex h-9 shrink-0 items-center gap-1.5 text-[0.8125rem] font-semibold text-fg" data-testid="status-label">
            <StatusIcon status={task.status} className="size-3.5" />
            {t(`status_${task.status}`)}
          </span>
        )}
      </div>
    </article>
  );
}
