import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { authEnabled } from "@/lib/supabase/config";
import { getAdminAccess, requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getActivity, getMemberChoices, getTasks, lastKinds, toBoardRow, toChoiceRow, toHistoryRow } from "@/lib/founders";
import { FoundersPanel, TaskBoard } from "@/components/founders";
import { addFounder, moveTask, removeFounder } from "./actions";
import { loadFoundersContext } from "./load";

export async function generateMetadata({ params }: PageProps<"/[locale]/founders">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "founders" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * Founders' tasks (DECISIONS 30.11), look A: a board in three status columns, stacked on phones.
 * Founders only (a separate mark, not every admin): anyone else gets a 404, and RLS returns nothing
 * to them anyway. Dynamic (it reads the session). The look is the designer's (components/founders);
 * this page only loads and resolves the rows.
 */
export default async function FoundersPage({ params }: PageProps<"/[locale]/founders">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  // The site owner opens the board too, read-only (DECISIONS 30.11): every write is a founders-only
  // RPC, and the founders' list (adding and removing founders) isn't shown to them.
  const viewer = await requireFounder("/founders", { owner: true });
  const { founder } = await getAdminAccess();

  const supabase = await createClient();
  if (!supabase) notFound();
  const [ctx, tasks, activity, choices, tb] = await Promise.all([
    loadFoundersContext(supabase, locale, viewer.member.id),
    getTasks(supabase),
    getActivity(supabase, { limit: 300 }),
    founder ? getMemberChoices(supabase) : Promise.resolve([]),
    getTranslations("foundersBoard"),
  ]);
  const { t } = ctx;
  const lastKind = lastKinds(activity);
  const rows = (tasks ?? []).map((task) => toBoardRow(task, { ...ctx.names, events: ctx.events, lastKind, today: ctx.today }));
  const recent = activity.slice(0, 12).map((a) => toHistoryRow(a, ctx.history));

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
        <header className="grid gap-3">
          <p className={locale === "he" ? "eyebrow-he text-sm" : "eyebrow-pixel text-[0.6875rem]"}>{tb("eyebrow")}</p>
          {/* The board's own heading says who sees it (the designer's TaskBoard). */}
          <h1 className="text-[clamp(2rem,7vw,3rem)] leading-[1.05] font-extrabold text-fg">{t("title")}</h1>
        </header>

        {tasks === null ? (
          <p role="alert" className="text-fg-muted">
            {t("errorGeneric")}
          </p>
        ) : (
          <TaskBoard tasks={rows} me={ctx.me} today={ctx.today} locale={locale} basePath="/founders" moveTask={founder ? moveTask : undefined} readOnly={!founder} activity={recent} showTitle={false} />
        )}

        {founder && <FoundersPanel founders={ctx.founderRows} choices={choices.map(toChoiceRow)} addFounder={addFounder} removeFounder={removeFounder} />}
      </div>
    </div>
  );
}
