import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";
import { routing, type Locale } from "@/i18n/routing";
import { authEnabled } from "@/lib/supabase/config";
import { requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { signPhotos } from "@/lib/members/photos";
import { israelToday } from "@/lib/initiatives";
import { TASK_STATUSES, boardColumns, getActivity, getFounderPeople, getMemberChoices, getTaskEvents, getTasks, lastKinds, toBoardRow } from "@/lib/founders";
import { ActionForm } from "@/components/admin/action-form";
import { panelClass } from "@/components/admin/styles";
import { ActivityLine, FoundersPanel, TaskCard, TaskFields, statusLabel } from "@/components/founders/task-bits";
import { cn } from "@/lib/utils";
import { addFounder, createTask, moveTask, removeFounder } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/founders">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "founders" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * Founders' tasks (DECISIONS 30.11), look A: a board in three status columns, stacked on phones.
 * Founders only (a mark set in management, not every admin): anyone else gets a 404, and RLS
 * returns nothing to them anyway. Dynamic (it reads the session).
 */
export default async function FoundersPage({ params }: PageProps<"/[locale]/founders">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireFounder("/founders");

  const [t, supabase] = await Promise.all([getTranslations("founders"), createClient()]);
  if (!supabase) notFound();
  const [tasks, peopleList, events, activity, choices] = await Promise.all([
    getTasks(supabase),
    getFounderPeople(supabase),
    getTaskEvents(supabase),
    getActivity(supabase, { limit: 300 }),
    getMemberChoices(supabase),
  ]);
  const people = new Map(peopleList.map((p) => [p.member_id, p]));
  const founders = peopleList.filter((p) => p.is_founder);
  const photos = await signPhotos(supabase, peopleList.map((p) => p.photo_url));
  const today = israelToday();
  const columns = boardColumns(tasks ?? [], today);
  const ctx = { people, photos, events, lastKind: lastKinds(activity), today, someone: t("someone") };
  const recent = activity.slice(0, 12);

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
        <header className="grid gap-3">
          <p className={locale === "he" ? "eyebrow-he text-sm" : "eyebrow-pixel text-[0.6875rem]"}>{t("eyebrow")}</p>
          <h1 className="text-[clamp(2rem,7vw,3rem)] leading-[1.05] font-extrabold text-fg">{t("title")}</h1>
          <p className="max-w-[68ch] text-fg-muted">{t("body")}</p>
        </header>

        <details className={cn(panelClass, "group/add")} data-testid="add-task">
          <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-bold text-fg sm:p-5 [&::-webkit-details-marker]:hidden">
            <Plus aria-hidden className="size-5 text-brand-purple-soft" />
            {t("addTitle")}
            <ChevronDown aria-hidden className="ms-auto size-4 transition-transform duration-150 group-open/add:rotate-180" />
          </summary>
          <ActionForm action={createTask} resetOnSuccess className="grid gap-4 border-t border-border p-4 sm:p-5">
            <TaskFields founders={founders} events={events} locale={locale} />
            <button type="submit" className="btn btn-primary h-10 w-full px-5 text-sm sm:w-fit">
              {t("add")}
            </button>
          </ActionForm>
        </details>

        {tasks === null ? (
          <p role="alert" className="text-fg-muted">
            {t("errorGeneric")}
          </p>
        ) : (
          <div className="grid items-start gap-6 md:grid-cols-3 md:gap-4" data-testid="founders-board">
            {TASK_STATUSES.map((s) => (
              <section key={s} aria-labelledby={`col-${s}`} className="grid gap-3" data-testid={`column-${s}`}>
                <h2 id={`col-${s}`} className="flex items-baseline justify-between gap-3 border-b border-border pb-2 text-lg font-bold text-fg">
                  {statusLabel(t, s)}
                  <span className="text-sm font-normal text-fg-subtle">{t("columnCount", { n: columns[s].length })}</span>
                </h2>
                {columns[s].length ? (
                  <ul className="grid gap-3">
                    {columns[s].map((task) => (
                      <li key={task.id}>
                        <TaskCard row={toBoardRow(task, ctx)} locale={locale} moveTask={moveTask} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-fg-subtle">{t("columnEmpty")}</p>
                )}
              </section>
            ))}
          </div>
        )}

        <FoundersPanel
          founders={founders}
          choices={choices}
          photos={photos}
          meId={viewer.member.id}
          addFounder={addFounder}
          removeFounder={removeFounder}
        />

        <section aria-labelledby="recent" className={cn(panelClass, "grid gap-3 p-4 sm:p-5")} data-testid="recent-changes">
          <h2 id="recent" className="text-lg font-bold text-fg">
            {t("recentTitle")}
          </h2>
          {recent.length ? (
            <ul className="grid gap-3">
              {recent.map((a) => (
                <ActivityLine key={a.id} a={a} people={people} events={events} locale={locale} showTask />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-fg-subtle">{t("historyEmpty")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
