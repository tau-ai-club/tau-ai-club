import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { loc } from "@/lib/event-format";
import { cn } from "@/lib/utils";
import { AdminHeader } from "@/components/admin/admin-header";
import { hintClass, panelClass, panelTitle } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/feedback">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return { title: t("adminTitle"), robots: { index: false, follow: false } };
}

type Result = {
  event_id: string;
  slug: string;
  title_he: string;
  title_en: string;
  starts_at: string;
  answers: number;
  avg_score: number | string | null;
  distribution: number[];
  improve: string[];
  keep: string[];
};

/**
 * The feedback results (DECISIONS 03.12, 06.12), founders, the site owner and the feedback job. Anonymous: the database
 * function behind this returns counts, the average, the spread and the notes, never a member id,
 * name, email or time, and the notes in an order that says nothing about who wrote them.
 */
export default async function AdminFeedbackPage({ params }: PageProps<"/[locale]/admin/feedback">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireAdmin("/admin/feedback", "feedback");
  const t = await getTranslations("feedback");
  const ta = await getTranslations("admin");
  const supabase = await createClient();
  const { data, error } = supabase ? await supabase.rpc("admin_feedback_results") : { data: null, error: null };
  const results = (Array.isArray(data) ? data : []) as Result[];

  const notes = (title: string, list: string[], testid: string) => (
    <div className="grid gap-2">
      <h4 className="text-sm font-bold text-fg">{title}</h4>
      {list.length === 0 ? (
        <p className={hintClass}>{t("noNotes")}</p>
      ) : (
        <ul className="grid gap-2" data-testid={testid}>
          {list.map((n, i) => (
            <li key={i} className="rounded-md border border-border bg-bg-deep/40 p-3 text-[0.9375rem] leading-relaxed whitespace-pre-line text-fg-muted">
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="grid gap-8">
      <AdminHeader title={t("adminTitle")} body={t("adminBody")} alert={error ? ta("errorGeneric") : null} />
      {results.length === 0 ? (
        <p className="text-fg-muted" data-testid="feedback-empty">
          {t("noMeetings")}
        </p>
      ) : (
        <ul className="grid gap-6" data-testid="feedback-results">
          {results.map((r) => (
            <li key={r.event_id} className={cn(panelClass, "grid gap-4 p-4 sm:p-5")} data-testid="feedback-result" data-copy="data">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className={panelTitle} data-copy="data">{loc(r, "title", locale)}</h2>
                <p className="text-sm text-fg-subtle">
                  <bdi>{updateDate(r.starts_at, locale)}</bdi>
                </p>
              </div>
              {r.answers === 0 ? (
                <p className="text-fg-muted">{t("noAnswers")}</p>
              ) : (
                <>
                  <p className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
                    <span className="text-3xl font-extrabold text-fg" data-testid="feedback-avg">
                      <bdi>{Number(r.avg_score).toFixed(2)}</bdi>
                    </span>
                    <span className="text-fg-muted">{t("answerCount", { count: r.answers })}</span>
                  </p>
                  <ol className="grid max-w-md gap-1" aria-label={t("spread")} dir="ltr">
                    {[5, 4, 3, 2, 1].map((score) => (
                      <li key={score} className="grid grid-cols-[1.5rem_1fr_2rem] items-center gap-2 text-sm text-fg-muted">
                        <span>{score}</span>
                        <span className="h-2 rounded-sm bg-bg-deep/70">
                          <span className="block h-2 rounded-sm bg-brand-purple" style={{ width: `${(100 * (r.distribution[score - 1] ?? 0)) / r.answers}%` }} />
                        </span>
                        <span>{r.distribution[score - 1] ?? 0}</span>
                      </li>
                    ))}
                  </ol>
                  {notes(t("improveTitle"), r.improve, "feedback-improve")}
                  {notes(t("keepTitle"), r.keep, "feedback-keep")}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
