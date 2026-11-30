import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { routing, type Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { authEnabled } from "@/lib/supabase/config";
import { requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { signPhotos } from "@/lib/members/photos";
import { israelToday } from "@/lib/initiatives";
import { formatWhen, getActivity, getComments, getFounderPeople, getTask, getTaskEvents, isLate } from "@/lib/founders";
import { ActionForm } from "@/components/admin/action-form";
import { dangerBtn, inputClass, labelClass, panelClass, panelTitle, smallBtn } from "@/components/admin/styles";
import { ActivityLine, LateTag, OwnerList, TaskFields, statusLabel } from "@/components/founders/task-bits";
import { MemberAvatar } from "@/components/members/member-avatar";
import { loc } from "@/lib/event-format";
import { cn } from "@/lib/utils";
import { addComment, deleteComment, deleteTask, updateTask } from "../actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/founders/[id]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "founders" });
  // No task name in the title: metadata stays generic.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** One founders' task: edit it (status too), talk about it, see who changed what, delete it. */
export default async function FounderTaskPage({ params }: PageProps<"/[locale]/founders/[id]">) {
  const { locale: lc, id } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireFounder(`/founders/${id}`);

  const [t, supabase] = await Promise.all([getTranslations("founders"), createClient()]);
  if (!supabase) notFound();
  const task = await getTask(supabase, id);
  if (!task) notFound();
  const [peopleList, events, comments, history] = await Promise.all([
    getFounderPeople(supabase),
    getTaskEvents(supabase),
    getComments(supabase, task.id),
    getActivity(supabase, { taskId: task.id, limit: 100 }),
  ]);
  const people = new Map(peopleList.map((p) => [p.member_id, p]));
  const founders = peopleList.filter((p) => p.is_founder);
  const photos = await signPhotos(supabase, peopleList.map((p) => p.photo_url));
  const late = isLate(task, israelToday());
  const event = task.event_id ? events.find((e) => e.id === task.event_id) : undefined;
  const Back = locale === "he" ? ChevronRight : ChevronLeft;
  const me = viewer.member.id;

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-3xl gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
        <Link href="/founders" className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg" data-testid="back-to-board">
          <Back aria-hidden className="size-4" />
          {t("back")}
        </Link>

        <header className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tag">{statusLabel(t, task.status)}</span>
            {late && <LateTag t={t} />}
          </div>
          <h1 className="text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.1] font-extrabold break-words text-fg" data-testid="task-title">
            {task.title}
          </h1>
          <OwnerList ids={task.owners} people={people} photos={photos} t={t} size={28} />
          {event && (
            <p className="text-sm text-fg-muted" data-testid="task-event">
              {t("fieldEvent")}:{" "}
              <Link href={`/events/${event.slug}`} className="text-brand-purple-soft underline underline-offset-4">
                {loc(event, "title", locale)}
              </Link>
            </p>
          )}
        </header>

        <section aria-labelledby="edit" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")}>
          <h2 id="edit" className={panelTitle}>
            {t("editTitle")}
          </h2>
          <ActionForm action={updateTask} className="grid gap-4">
            <input type="hidden" name="task_id" value={task.id} />
            <TaskFields task={task} founders={founders} events={events} locale={locale} withStatus />
            <button type="submit" className="btn btn-primary h-10 w-full px-5 text-sm sm:w-fit">
              {t("save")}
            </button>
          </ActionForm>
        </section>

        <section aria-labelledby="comments" className="grid gap-4" data-testid="task-comments">
          <h2 id="comments" className={panelTitle}>
            {t("commentsTitle")}
          </h2>
          {comments.length ? (
            <ul className="grid gap-3">
              {comments.map((c) => {
                const p = c.author_id ? people.get(c.author_id) : undefined;
                const name = p?.full_name ?? t("someone");
                return (
                  <li key={c.id} className="flex gap-3 rounded-lg border border-border bg-bg-raised p-3 sm:p-4" data-testid="comment">
                    <MemberAvatar name={name} src={p?.photo_url ? (photos.get(p.photo_url) ?? null) : null} size={32} />
                    <div className="grid min-w-0 grow gap-1">
                      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                        <span className="font-semibold text-fg">{name}</span>
                        <span className="text-xs text-fg-subtle">
                          <bdi>{formatWhen(c.created_at, locale)}</bdi>
                        </span>
                      </p>
                      <p className="text-fg-muted break-words whitespace-pre-line">{c.body}</p>
                      {c.author_id === me && (
                        <ActionForm action={deleteComment} confirmText={t("commentDeleteConfirm")} className="contents">
                          <input type="hidden" name="comment_id" value={c.id} />
                          <input type="hidden" name="task_id" value={task.id} />
                          <button type="submit" className="w-fit text-xs text-fg-subtle underline underline-offset-4 hover:text-fg">
                            {t("commentDelete")}
                          </button>
                        </ActionForm>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-fg-subtle">{t("commentsEmpty")}</p>
          )}
          <ActionForm action={addComment} resetOnSuccess className="grid gap-2">
            <input type="hidden" name="task_id" value={task.id} />
            <label className={labelClass}>
              {t("commentLabel")}
              <textarea name="body" required maxLength={2000} rows={3} className={cn(inputClass, "h-auto min-h-24 py-2.5 leading-relaxed")} />
            </label>
            <button type="submit" className={cn(smallBtn, "w-fit")}>
              {t("commentSend")}
            </button>
          </ActionForm>
        </section>

        <section aria-labelledby="history" className={cn(panelClass, "grid gap-3 p-4 sm:p-5")} data-testid="task-history">
          <h2 id="history" className={panelTitle}>
            {t("historyTitle")}
          </h2>
          {history.length ? (
            <ul className="grid gap-3">
              {history.map((a) => (
                <ActivityLine key={a.id} a={a} people={people} events={events} locale={locale} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fg-subtle">{t("historyEmpty")}</p>
          )}
        </section>

        <ActionForm action={deleteTask} confirmText={t("deleteConfirm", { title: task.title })} className="flex flex-wrap gap-2">
          <input type="hidden" name="task_id" value={task.id} />
          <input type="hidden" name="back" value="1" />
          <button type="submit" className={dangerBtn} data-testid="delete-task">
            <Trash2 aria-hidden className="size-4" />
            {t("deleteTask")}
          </button>
        </ActionForm>
      </div>
    </div>
  );
}
