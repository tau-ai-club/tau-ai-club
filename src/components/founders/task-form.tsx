"use client";

import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { formatShortDate } from "@/lib/event-format";
import { cn } from "@/lib/utils";
import { StatusIcon } from "./icons";
import { addDays, whenLabel } from "./logic";
import { OwnerSquare } from "./task-bits";
import { STATUSES, type ActionResult, type BoardTask, type Founder, type LinkLike, type TaskChange, type TaskEventRef, type TaskStatus } from "./types";

const field = "grid gap-2";
const label = "text-sm font-semibold text-fg";
const hint = "m-0 text-[0.8125rem] text-fg-subtle";
const input =
  "min-h-11 w-full rounded-md border border-border-strong bg-bg px-3 text-base text-fg placeholder:text-fg-faint focus-visible:border-brand-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple";
const choice =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-purple has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/15 has-[:checked]:text-fg";

/**
 * New task / edit task (mock: notes/founders-tasks-30-11, task-*.png).
 *
 * A plain form posted to a server action (`action`, the builder's): it gets FormData with
 * `title`, `owners` (one entry per picked founder id), `status`, `due_on` ("YYYY-MM-DD" or ""),
 * `event_id` ("" for none) and, when editing, `id`. Owners are real checkboxes and status real
 * radios, so it works with the keyboard and a screen reader as is. "Me" is always the first owner
 * and is picked on a new task. The action answers `{ error: "errorTitle" | "errorOwners" |
 * "errorSave" }` (a key in the founders messages) or redirects.
 */
export function TaskForm({
  task,
  founders,
  me,
  events,
  today,
  locale,
  basePath,
  initialStatus = "todo",
  action,
  deleteAction,
  lastSaved,
  LinkAs,
}: {
  task?: BoardTask | null;
  founders: readonly Founder[];
  me: Founder;
  events: readonly TaskEventRef[];
  today: string;
  locale: Locale;
  basePath: string;
  initialStatus?: TaskStatus;
  action: (prev: ActionResult, data: FormData) => Promise<ActionResult>;
  deleteAction?: (data: FormData) => Promise<void>;
  lastSaved?: TaskChange | null;
  LinkAs: LinkLike;
}) {
  const t = useTranslations("founders");
  const [state, formAction, saving] = useActionState(action, undefined);
  const [due, setDue] = useState(task?.due_on ?? "");
  const [confirming, setConfirming] = useState(false);
  const dueRef = useRef<HTMLInputElement>(null);
  const editing = !!task;
  const picked = new Set(task ? task.owners.map((o) => o.id) : [me.id]);
  // Me first, then the others in their given order.
  const people = [me, ...founders.filter((f) => f.id !== me.id)];
  const error = state && state.error ? state.error : null;

  const quick: [string, string][] = [
    [t("dueToday"), today],
    [t("dueTomorrow"), addDays(today, 1)],
    [t("dueWeek"), addDays(today, 7)],
    [t("dueNone"), ""],
  ];

  return (
    <section aria-label={t("detailsLabel")} className="grid gap-6 rounded-lg border border-border-strong bg-bg-raised p-5 shadow-[var(--highlight-top)] sm:p-6" data-testid="task-form">
      <form action={formAction} className="grid gap-6">
        {task ? <input type="hidden" name="id" value={task.id} /> : null}

        <div className={field}>
          <label htmlFor="task-title" className={label}>
            {t("fieldTitle")}
          </label>
          <input
            id="task-title"
            name="title"
            required
            maxLength={200}
            defaultValue={task?.title ?? ""}
            placeholder={t("titlePlaceholder")}
            autoFocus={!editing}
            aria-invalid={error === "errorTitle" || undefined}
            className={cn(input, "text-lg font-semibold")}
          />
        </div>

        <fieldset className={cn(field, "m-0 border-0 p-0")}>
          <legend className={cn(label, "mb-2 p-0")}>{t("fieldOwners")}</legend>
          <p className={cn(hint, "-mt-1")}>{t("ownersHint")}</p>
          <div className="flex flex-wrap gap-2">
            {people.map((f) => (
              <label
                key={f.id}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border-strong ps-2.5 pe-3.5 text-[0.9375rem] text-fg-muted transition-colors hover:border-brand-purple-soft",
                  choice,
                )}
              >
                <input type="checkbox" name="owners" value={f.id} defaultChecked={picked.has(f.id)} className="size-4 accent-[var(--brand-purple)]" />
                <OwnerSquare founder={f} />
                {f.id === me.id ? t("me", { name: f.name }) : f.name}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className={cn(field, "m-0 border-0 p-0")}>
          <legend className={cn(label, "mb-2 p-0")}>{t("fieldStatus")}</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {STATUSES.map((s) => (
              <label
                key={s}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-border-strong px-2 text-[0.9375rem] text-fg-muted has-[:checked]:font-semibold",
                  choice,
                )}
              >
                <input type="radio" name="status" value={s} defaultChecked={(task?.status ?? initialStatus) === s} className="sr-only" />
                <StatusIcon status={s} className="size-4" />
                {t(`status_${s}`)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-6 sm:grid-cols-2">
          <div className={field}>
            <label htmlFor="task-due" className={label}>
              {t("fieldDue")}
            </label>
            <input ref={dueRef} id="task-due" type="date" name="due_on" value={due} onChange={(e) => setDue(e.target.value)} className={cn(input, "font-mono")} />
            <div className="flex flex-wrap gap-1.5">
              {quick.map(([text, value]) => (
                <button
                  key={text}
                  type="button"
                  aria-pressed={due === value}
                  onClick={() => setDue(value)}
                  className="rounded-full border border-border px-2.5 py-1 text-[0.8125rem] text-fg-subtle hover:border-brand-purple-soft aria-pressed:border-brand-purple-soft aria-pressed:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
          <div className={field}>
            <label htmlFor="task-event" className={label}>
              {t("fieldEvent")} <span className="font-normal text-fg-subtle">{t("optional")}</span>
            </label>
            <select id="task-event" name="event_id" defaultValue={task?.event?.id ?? ""} className={input}>
              <option value="">{t("noEvent")}</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {formatShortDate(e.starts_at, locale)} · {locale === "en" ? e.title_en : e.title_he}
                </option>
              ))}
            </select>
            <p className={hint}>{t("eventHint")}</p>
          </div>
        </div>

        {error ? (
          <p role="alert" className="m-0 rounded-md border border-destructive/50 px-3 py-2 text-sm text-destructive">
            {t(error as "errorSave")}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="btn btn-primary h-11 flex-[1_1_100%] px-5 sm:flex-none">
            {saving ? t("saving") : editing ? t("save") : t("add")}
          </button>
          {editing && lastSaved ? (
            <span className="text-[0.8125rem] text-fg-subtle">{t("savedBy", { name: lastSaved.by_name, when: whenLabel(lastSaved.at, locale) })}</span>
          ) : null}
          {!editing ? (
            <LinkAs href={basePath} className="btn btn-ghost h-11 px-4">
              {t("cancel")}
            </LinkAs>
          ) : null}
        </div>
      </form>

      {editing && deleteAction ? (
        <form action={deleteAction} className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <input type="hidden" name="id" value={task.id} />
          {confirming ? (
            <>
              <p role="alert" className="m-0 text-sm text-fg">
                {t("deleteConfirm")}
              </p>
              <button type="submit" className="btn btn-ghost h-10 border-destructive/60 px-4 text-destructive">
                {t("deleteYes")}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost h-10 px-4">
                {t("cancel")}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="btn btn-ghost h-10 px-4 text-destructive hover:border-destructive/60">
              {t("delete")}
            </button>
          )}
        </form>
      ) : null}
    </section>
  );
}
