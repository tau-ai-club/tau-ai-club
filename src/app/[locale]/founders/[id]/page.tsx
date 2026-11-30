import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { routing, type Locale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { authEnabled } from "@/lib/supabase/config";
import { getAdminAccess, requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getActivity, getComments, getTask, lastKinds, toBoardRow, toCommentRow, toHistoryRow } from "@/lib/founders";
import { TaskForm, TaskThread } from "@/components/founders";
import { addComment, deleteComment, deleteTask, updateTask } from "../actions";
import { loadFoundersContext } from "../load";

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
  // The site owner reads a task too (its comments and history), but doesn't get the edit form.
  const viewer = await requireFounder(`/founders/${id}`, { owner: true });
  const { founder } = await getAdminAccess();
  const supabase = await createClient();
  if (!supabase) notFound();
  const task = await getTask(supabase, id);
  if (!task) notFound();
  const [ctx, tb, comments, activity] = await Promise.all([
    loadFoundersContext(supabase, locale, viewer.member.id),
    getTranslations("foundersBoard"),
    getComments(supabase, task.id),
    getActivity(supabase, { taskId: task.id, limit: 100 }),
  ]);
  const row = toBoardRow(task, { ...ctx.names, events: ctx.events, lastKind: lastKinds(activity), today: ctx.today });
  const Back = locale === "he" ? ChevronRight : ChevronLeft;

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-3xl gap-6 px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
        <Link href="/founders" className="inline-flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg" data-testid="back-to-board">
          <Back aria-hidden className="size-4" />
          {tb("back")}
        </Link>
        <h1 className="text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.1] font-extrabold break-words text-fg" data-testid="task-title">
          {task.title}
        </h1>
        {founder && (
          <TaskForm
            task={row}
            eventId={task.event_id}
            founders={ctx.founders}
            me={ctx.me}
            events={ctx.events}
            today={ctx.today}
            locale={locale}
            basePath="/founders"
            action={updateTask}
            deleteAction={deleteTask}
            lastSaved={row.last_change ? { by_name: row.last_change.by_name, at: row.last_change.at } : null}
          />
        )}
        <TaskThread
          taskId={task.id}
          meId={viewer.member.id}
          comments={comments.map((c) => toCommentRow(c, ctx.names))}
          history={activity.map((a) => toHistoryRow(a, ctx.history))}
          locale={locale}
          addComment={founder ? addComment : undefined}
          deleteComment={deleteComment}
          readOnly={!founder}
        />
      </div>
    </div>
  );
}
