"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { StalePageNotice, isStalePage } from "@/components/admin/stale-page";
import { cn } from "@/lib/utils";
import { ActivityFeed } from "./history";
import { StatusIcon } from "./icons";
import { filterTasks, isLate, sortColumn, type BoardFilter } from "./logic";
import { TaskCard } from "./task-card";
import { STATUSES, type BoardTask, type Founder, type FormAction, type HistoryRow, type LinkLike, type TaskStatus } from "./types";

/** How many done tasks show before "N more done". */
export const DONE_PREVIEW = 2;

/**
 * The founders' task board (DECISIONS 30.11, look A; mock in notes/founders-tasks-30-11).
 *
 * Three columns side by side from 1024px; on narrower screens they stack, and a sticky bar of the
 * three counts jumps to each. Filters: all, mine, late. Status changes go through each card's
 * button (no drag needed): the board moves the card at once, posts `moveTask` (task_id, status),
 * and puts it back with the action's message if that fails. Below: the recent activity feed.
 *
 * Props are plain data plus server actions; the page (builder) loads them. `basePath` is the
 * board's route, e.g. "/founders": a task is `${basePath}/${id}`, a new one `${basePath}/new`.
 * `today` is Israel's date ("YYYY-MM-DD") from the server.
 *
 * `readOnly` (the site owner, DECISIONS 01.12): no new-task button, no per-column +, and each
 * status is a plain label with no menu. Filters, the done toggle and opening a task stay.
 */
export function TaskBoard({
  tasks: fromServer,
  me,
  today,
  locale,
  basePath,
  moveTask,
  activity = [],
  showTitle = true,
  readOnly = false,
  LinkAs,
}: {
  /** View only: hides every add and status control. `moveTask` is then not needed. */
  readOnly?: boolean;
  /** False when the page already has its own h1 (the lead and the new-task button stay). */
  showTitle?: boolean;
  tasks: readonly BoardTask[];
  me: Founder;
  today: string;
  locale: Locale;
  basePath: string;
  moveTask?: FormAction;
  activity?: readonly HistoryRow[];
  LinkAs: LinkLike;
}) {
  const t = useTranslations("foundersBoard");
  const [tasks, setTasks] = useState(fromServer);
  // A fresh server render (after any action) replaces the local copy.
  const [seen, setSeen] = useState(fromServer);
  if (seen !== fromServer) {
    setSeen(fromServer);
    setTasks(fromServer);
  }
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [allDone, setAllDone] = useState(false);
  const [problem, setProblem] = useState<{ message: string; stale?: boolean } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function move(id: string, status: TaskStatus) {
    const post = moveTask;
    if (readOnly || !post) return;
    const before = tasks;
    setProblem(null);
    setMoving(id);
    setTasks((list) =>
      list.map((x) => (x.id === id ? { ...x, status, late: status === "done" ? false : x.late, last_change: { by_name: me.name, kind: "status", at: new Date().toISOString(), to: status } } : x)),
    );
    startTransition(async () => {
      const fd = new FormData();
      fd.set("task_id", id);
      fd.set("status", status);
      try {
        const r = await post(null, fd);
        if (!r?.ok) {
          setTasks(before);
          setProblem({ message: r?.message || t("moveFailed") });
        }
      } catch (e) {
        setTasks(before);
        setProblem(isStalePage(e) ? { message: "", stale: true } : { message: t("moveFailed") });
      }
      setMoving(null);
    });
  }

  const shown = filterTasks(tasks, filter, me.id, today);
  const lateCount = tasks.filter((x) => isLate(x, today)).length;
  const columns = STATUSES.map((s) => ({ status: s, list: sortColumn(shown, s, today) }));

  const FILTERS: { key: BoardFilter; label: string; count?: number }[] = [
    { key: "all", label: t("filterAll") },
    { key: "mine", label: t("filterMine") },
    { key: "late", label: t("filterLate"), count: lateCount },
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5" data-testid="task-board">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="grid gap-1.5">
          {showTitle ? <h1 className="m-0 text-[2rem] leading-tight text-fg">{t("title")}</h1> : null}
          <p className="m-0 max-w-[46ch] text-fg-muted">{t(readOnly ? "leadReadOnly" : "lead")}</p>
        </div>
        {readOnly ? (
          <span className="inline-flex h-9 items-center rounded-full border border-border-strong px-3.5 text-sm text-fg-muted" data-testid="read-only">
            {t("readOnly")}
          </span>
        ) : (
          <LinkAs href={`${basePath}/new`} className="btn btn-primary h-11 px-4" data-testid="new-task">
            <span aria-hidden>＋</span>
            {t("newTask")}
          </LinkAs>
        )}
      </div>

      <div role="group" aria-label={t("filtersLabel")} className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong px-3.5 text-sm text-fg-muted transition-colors hover:border-brand-purple-soft",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple",
              filter === f.key && "border-brand-purple-soft bg-surface text-fg",
            )}
          >
            {f.label}
            {f.count ? <span className="font-mono font-semibold text-destructive">{f.count}</span> : null}
          </button>
        ))}
      </div>

      {problem?.stale ? <StalePageNotice /> : null}
      {problem && !problem.stale ? (
        <p role="alert" className="m-0 rounded-md border border-destructive/50 px-3 py-2 text-sm text-destructive">
          {problem.message}
        </p>
      ) : null}

      {/* Phone and tablet: the three counts, sticky, each a jump to its stacked column. */}
      <nav aria-label={t("jumpLabel")} className="sticky top-0 z-20 -mx-1 grid grid-cols-3 gap-1.5 bg-bg/90 px-1 py-2 backdrop-blur-sm lg:hidden">
        {columns.map((c) => (
          <a
            key={c.status}
            href={`#col-${c.status}`}
            className="grid justify-items-center gap-0.5 rounded-md border border-border bg-bg-raised px-1 py-1.5 text-[0.8125rem] text-fg-muted focus-visible:outline-2 focus-visible:outline-brand-purple"
          >
            <StatusIcon status={c.status} className="size-4" />
            {t(`status_${c.status}`)}
            <b className="font-mono text-base font-medium text-fg">{c.list.length}</b>
          </a>
        ))}
      </nav>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-3 lg:items-start lg:gap-5">
        {columns.map(({ status, list }) => {
          const cut = status === "done" && !allDone && list.length > DONE_PREVIEW + 1;
          const visible = cut ? list.slice(0, DONE_PREVIEW) : list;
          return (
            <section
              key={status}
              id={`col-${status}`}
              aria-labelledby={`col-${status}-h`}
              data-testid={`column-${status}`}
              className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)] content-start gap-3 lg:min-h-[36rem] lg:rounded-lg lg:border lg:border-border lg:bg-bg-raised/55 lg:p-3.5"
            >
              <div className="flex items-center gap-2.5 px-0.5">
                <StatusIcon status={status} />
                <h2 id={`col-${status}-h`} className="m-0 text-lg text-fg">
                  {t(`status_${status}`)}
                </h2>
                <span className="rounded-sm border border-border-strong px-1.5 font-mono text-[0.8125rem] text-fg-subtle">
                  <span aria-hidden>{list.length}</span>
                  <span className="sr-only">{t("countLabel", { count: list.length })}</span>
                </span>
                {readOnly ? null : (
                  <LinkAs
                    href={`${basePath}/new?status=${status}`}
                    aria-label={t("addIn", { status: t(`status_${status}`) })}
                    className="ms-auto inline-grid size-9 place-items-center rounded-md border border-dashed border-border-strong text-lg text-fg-muted hover:border-brand-purple hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                  >
                    <span aria-hidden>＋</span>
                  </LinkAs>
                )}
              </div>
              {visible.length === 0 ? (
                <p className="m-0 rounded-lg border border-dashed border-border px-4 py-5 text-center text-sm text-fg-subtle">
                  {filter === "all" ? t("emptyColumn") : t("emptyFiltered")}
                </p>
              ) : (
                <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0">
                  {visible.map((task) => (
                    <li key={task.id}>
                      <TaskCard task={task} href={`${basePath}/${task.id}`} today={today} locale={locale} onMove={readOnly ? undefined : (s) => move(task.id, s)} pending={moving === task.id} LinkAs={LinkAs} />
                    </li>
                  ))}
                </ul>
              )}
              {status === "done" && list.length > DONE_PREVIEW + 1 ? (
                <button
                  type="button"
                  aria-expanded={allDone}
                  onClick={() => setAllDone((v) => !v)}
                  className="rounded-lg border border-dashed border-border-strong p-3 text-center text-sm text-brand-purple-soft hover:border-brand-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                >
                  {allDone ? t("lessDone") : t("moreDone", { count: list.length - DONE_PREVIEW })}
                </button>
              ) : null}
            </section>
          );
        })}
      </div>

      <ActivityFeed rows={activity} locale={locale} basePath={basePath} LinkAs={LinkAs} />
    </div>
  );
}
