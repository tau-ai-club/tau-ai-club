import { AlertTriangle, CalendarDays, CalendarRange, MessageSquare } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { loc } from "@/lib/event-format";
import {
  TASK_STATUSES,
  formatDue,
  formatWhen,
  type Activity,
  type BoardRow,
  type FounderPerson,
  type FounderTask,
  type TaskEvent,
  type TaskStatus,
} from "@/lib/founders";
import { ActionForm, type FormAction } from "@/components/admin/action-form";
import { inputClass, labelClass, hintClass, panelClass, smallBtn } from "@/components/admin/styles";
import { MemberAvatar } from "@/components/members/member-avatar";
import { cn } from "@/lib/utils";

// Founders' tasks (DECISIONS 30.11), look A: a board in three status columns. Server components; the
// forms post to the founders' Server Actions. The designer owns the look and the icons.

export type People = Map<string, FounderPerson>;
export type Photos = Map<string, string>;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is used
const foundersT = () => getTranslations("founders");
type T = Awaited<ReturnType<typeof foundersT>>;

export const statusLabel = (t: T, s: TaskStatus) => t(s === "todo" ? "statusTodo" : s === "doing" ? "statusDoing" : "statusDone");

export function eventTitle(events: TaskEvent[], id: string | null, locale: Locale): string | null {
  const e = id ? events.find((x) => x.id === id) : null;
  return e ? loc(e, "title", locale) : null;
}

/** "Late" in words and color (never color alone). */
export function LateTag({ t }: { t: T }) {
  return (
    <span className="tag inline-flex items-center gap-1 border-destructive/60 text-destructive" data-testid="task-late">
      <AlertTriangle aria-hidden className="size-3.5" />
      {t("late")}
    </span>
  );
}

export function OwnerList({ ids, people, photos, t, size = 24 }: { ids: string[]; people: People; photos: Photos; t: T; size?: number }) {
  if (!ids.length) return <p className="text-sm text-fg-subtle">{t("noOwner")}</p>;
  return (
    <ul aria-label={t("owners")} className="flex flex-wrap gap-x-3 gap-y-1.5" data-testid="task-owners">
      {ids.map((id) => {
        const p = people.get(id);
        const name = p?.full_name ?? t("someone");
        return (
          <li key={id} className="flex min-w-0 items-center gap-1.5 text-sm text-fg">
            <MemberAvatar name={name} src={p?.photo_url ? (photos.get(p.photo_url) ?? null) : null} size={size} />
            <span className="min-w-0 break-words">{name}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One card. It gets a plain BoardRow (the interface agreed with the designer) and the move action as
 * a prop; it never fetches.
 */
export async function TaskCard({ row, locale, moveTask }: { row: BoardRow; locale: Locale; moveTask: FormAction }) {
  const t = await getTranslations("founders");
  const moves = TASK_STATUSES.filter((s) => s !== row.status);
  return (
    <article
      className={cn("grid gap-3 rounded-lg border bg-bg-raised p-4", row.late ? "border-destructive/50" : "border-border")}
      data-testid="task-card"
      data-status={row.status}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 text-base font-bold break-words text-fg">
          <Link href={`/founders/${row.id}`} className="rounded-sm hover:underline hover:underline-offset-4" aria-label={t("openLabel", { title: row.title })}>
            {row.title}
          </Link>
        </h3>
        {row.late && <LateTag t={t} />}
      </div>

      {row.owners.length ? (
        <ul aria-label={t("owners")} className="flex flex-wrap gap-x-3 gap-y-1.5" data-testid="task-owners">
          {row.owners.map((o) => (
            <li key={o.id} className="flex min-w-0 items-center gap-1.5 text-sm text-fg">
              <MemberAvatar name={o.name} src={o.photo} size={24} />
              <span className="min-w-0 break-words">{o.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-subtle">{t("noOwner")}</p>
      )}

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        {row.due_on && (
          <li className={cn("flex items-center gap-1.5", row.late && "text-destructive")} data-testid="task-due">
            <CalendarDays aria-hidden className="size-4 shrink-0" />
            {t("due", { date: formatDue(row.due_on, locale) })}
          </li>
        )}
        {row.event && (
          <li className="flex min-w-0 items-center gap-1.5" data-testid="task-event">
            <CalendarRange aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 break-words">{loc(row.event, "title", locale)}</span>
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <MessageSquare aria-hidden className="size-4 shrink-0" />
          {t("comments", { n: row.comment_count })}
        </li>
      </ul>

      {row.last_change && (
        <p className="text-xs text-fg-subtle" data-testid="task-last-change">
          {t("lastChange", { name: row.last_change.by_name })} · <bdi>{formatWhen(row.last_change.at, locale)}</bdi>
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {moves.map((s) => (
          <ActionForm key={s} action={moveTask} className="contents">
            <input type="hidden" name="task_id" value={row.id} />
            <input type="hidden" name="status" value={s} />
            <button type="submit" className={cn(smallBtn, "h-9")} data-testid={`move-${s}`}>
              {t("moveTo", { status: statusLabel(t, s) })}
            </button>
          </ActionForm>
        ))}
      </div>
    </article>
  );
}

/**
 * The founders, inside the tab (DECISIONS 30.11, second row): only founders add or remove founders,
 * and the database keeps the last one. Names only.
 */
export async function FoundersPanel({
  founders,
  choices,
  photos,
  meId,
  addFounder,
  removeFounder,
}: {
  founders: FounderPerson[];
  choices: { member_id: string; full_name: string }[];
  photos: Photos;
  meId: string;
  addFounder: FormAction;
  removeFounder: FormAction;
}) {
  const t = await getTranslations("founders");
  return (
    <section aria-labelledby="founders-list" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")} data-testid="founders-panel">
      <div className="grid gap-1">
        <h2 id="founders-list" className="text-lg font-bold text-fg">
          {t("foundersTitle")}
        </h2>
        <p className="max-w-[65ch] text-sm text-fg-muted">{t("foundersBody")}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {founders.map((f) => (
          <li key={f.member_id} className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-bg-deep/45 py-1 ps-1.5 pe-1.5 text-sm text-fg" data-testid="founder-chip">
            <MemberAvatar name={f.full_name} src={f.photo_url ? (photos.get(f.photo_url) ?? null) : null} size={24} />
            <span className="min-w-0 break-words">
              {f.full_name} {f.member_id === meId && <span className="text-fg-subtle">{t("you")}</span>}
            </span>
            {founders.length > 1 && (
              <ActionForm action={removeFounder} confirmText={t("removeFounderConfirm", { name: f.full_name })} className="contents">
                <input type="hidden" name="member_id" value={f.member_id} />
                <button type="submit" className="rounded px-1.5 py-0.5 text-xs text-fg-subtle underline underline-offset-4 hover:text-fg" aria-label={t("removeFounderLabel", { name: f.full_name })}>
                  {t("removeFounder")}
                </button>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      {choices.length > 0 && (
        <ActionForm action={addFounder} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className={cn(labelClass, "min-w-0 grow sm:grow-0")}>
            {t("fieldMember")}
            <select name="member_id" required defaultValue="" className={cn(inputClass, "sm:w-72")}>
              <option value="" disabled>
                {t("chooseMember")}
              </option>
              {choices.map((c) => (
                <option key={c.member_id} value={c.member_id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={smallBtn} data-testid="add-founder">
            {t("addFounder")}
          </button>
        </ActionForm>
      )}
    </section>
  );
}

/** The fields shared by "new task" and "edit": name, owners (founders only), due date, event. */
export async function TaskFields({
  task,
  founders,
  events,
  locale,
  withStatus = false,
}: {
  task?: FounderTask;
  founders: FounderPerson[];
  events: TaskEvent[];
  locale: Locale;
  withStatus?: boolean;
}) {
  const t = await getTranslations("founders");
  const owners = new Set(task?.owners ?? []);
  return (
    <>
      <label className={labelClass}>
        {t("fieldTitle")}
        <input name="title" required maxLength={200} defaultValue={task?.title} autoComplete="off" className={inputClass} />
      </label>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-medium text-fg-muted">{t("fieldOwners")}</legend>
        <div className="flex flex-wrap gap-2">
          {founders.map((f) => (
            <label
              key={f.member_id}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg-deep/45 px-3 text-sm text-fg has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/15"
            >
              <input type="checkbox" name="owners" value={f.member_id} defaultChecked={owners.has(f.member_id)} className="size-4 accent-brand-purple" />
              {f.full_name}
            </label>
          ))}
        </div>
        <p className={hintClass}>{t("fieldOwnersHint")}</p>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          {t("fieldDue")}
          <input name="due_on" type="date" defaultValue={task?.due_on ?? ""} className={cn(inputClass, "text-start")} />
        </label>
        <label className={labelClass}>
          {t("fieldEvent")}
          <select name="event_id" defaultValue={task?.event_id ?? ""} className={inputClass}>
            <option value="">{t("noEvent")}</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {formatDue(e.starts_at.slice(0, 10), locale)} · {loc(e, "title", locale)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {withStatus && task && (
        <label className={labelClass}>
          {t("fieldStatus")}
          <select name="status" defaultValue={task.status} className={inputClass}>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(t, s)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

/** One history line: who, what, when (and which task, on the board's feed). */
export async function ActivityLine({
  a,
  people,
  events,
  locale,
  showTask = false,
}: {
  a: Activity;
  people: People;
  events: TaskEvent[];
  locale: Locale;
  showTask?: boolean;
}) {
  const t = await getTranslations("founders");
  const name = (id: unknown) => (typeof id === "string" ? (people.get(id)?.full_name ?? t("someone")) : t("someone"));
  const names = (ids: unknown) => (Array.isArray(ids) ? ids.map(name).join(", ") : "");
  const d = a.detail ?? {};
  const parts: string[] = [];
  switch (a.action) {
    case "created":
      parts.push(t("actCreated"));
      break;
    case "renamed":
      parts.push(t("actRenamed", { to: String(d.to ?? "") }));
      break;
    case "status":
      parts.push(t("actStatus", { to: statusLabel(t, (d.to as TaskStatus) ?? "todo") }));
      break;
    case "due":
      parts.push(t("actDue", { to: typeof d.to === "string" ? formatDue(d.to, locale) : t("noDate") }));
      break;
    case "event":
      parts.push(d.to ? t("actEvent", { to: eventTitle(events, String(d.to), locale) ?? t("anEvent") }) : t("actEventCleared"));
      break;
    case "owners":
      if (Array.isArray(d.added) && d.added.length) parts.push(t("actOwnersAdded", { names: names(d.added) }));
      if (Array.isArray(d.removed) && d.removed.length) parts.push(t("actOwnersRemoved", { names: names(d.removed) }));
      break;
    case "deleted":
      parts.push(t("actDeleted"));
      break;
    case "founder_added":
      parts.push(t("actFounderAdded", { member: name(d.member) }));
      break;
    case "founder_removed":
      parts.push(t("actFounderRemoved", { member: name(d.member) }));
      break;
  }
  const taskTitle = showTask && a.task_title ? a.task_title : null;
  return (
    <li className="grid gap-0.5 text-sm" data-testid="activity-line" data-action={a.action}>
      <p className="text-fg">
        <span className="font-semibold">{name(a.actor_id)}</span> · {parts.join(" · ")}
        {taskTitle &&
          (a.task_id ? (
            <>
              {" · "}
              <Link href={`/founders/${a.task_id}`} className="text-brand-purple-soft underline-offset-4 hover:underline">
                {taskTitle}
              </Link>
            </>
          ) : (
            <> · {taskTitle}</>
          ))}
      </p>
      <p className="text-xs text-fg-subtle">
        <bdi>{formatWhen(a.at, locale)}</bdi>
      </p>
    </li>
  );
}
