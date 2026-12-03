import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getNow } from "@/lib/events";
import { loc } from "@/lib/event-format";
import { NOTE_MAX, SCORES } from "@/lib/feedback/rules";
import { cn } from "@/lib/utils";
import { ActionForm } from "@/components/admin/action-form";
import { inputClass, labelClass, panelClass } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";
import { saveFeedback } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/feedback">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

type EventRow = { id: string; slug: string; title_he: string; title_en: string; starts_at: string };
type Mine = { event_id: string; score: number; improve_note: string | null; keep_note: string | null };

/**
 * Meeting feedback, members only (DECISIONS 03.12). A PLAIN PLACEHOLDER: the member-facing look (the
 * block on the session page and the one-time popup after the meeting) is still being designed and will
 * replace this. Every meeting that has started, newest first, each with the same 3 questions; a
 * member's own answer is filled in and can be changed.
 */
export default async function FeedbackPage({ params }: PageProps<"/[locale]/feedback">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireMember("/feedback");
  const t = await getTranslations("feedback");
  const supabase = await createClient();
  const [ev, mine] = supabase
    ? await Promise.all([
        supabase.from("events").select("id, slug, title_he, title_en, starts_at").eq("status", "published").lte("starts_at", getNow().toISOString()).order("starts_at", { ascending: false }),
        supabase.from("meeting_feedback").select("event_id, score, improve_note, keep_note"),
      ])
    : [null, null];
  const events = (ev?.data ?? []) as EventRow[];
  const answers = new Map(((mine?.data ?? []) as Mine[]).map((m) => [m.event_id, m]));

  return (
    <main id="main" className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-10 sm:px-6">
      <header className="grid gap-2">
        <h1 className="text-[clamp(1.625rem,5vw,2.125rem)] leading-[1.15] font-extrabold text-fg">{t("title")}</h1>
        <p className="text-fg-muted">{t("intro")}</p>
      </header>
      {events.length === 0 ? (
        <p className="text-fg-muted" data-testid="feedback-none">
          {t("noMeetings")}
        </p>
      ) : (
        <ul className="grid gap-5" data-testid="feedback-meetings">
          {events.map((e) => {
            const a = answers.get(e.id);
            return (
              <li key={e.id} className={cn(panelClass, "grid gap-4 p-4 sm:p-5")} data-testid="feedback-meeting" data-answered={a ? "yes" : "no"}>
                <h2 className="text-lg font-bold text-fg">
                  {loc(e, "title", locale)} · <bdi>{updateDate(e.starts_at, locale)}</bdi>
                </h2>
                <ActionForm action={saveFeedback} className="grid gap-4">
                  <input type="hidden" name="event_id" value={e.id} />
                  <fieldset className="grid gap-2">
                    <legend className="mb-1 text-sm font-medium text-fg-muted">{t("scoreQuestion")}</legend>
                    <div className="flex flex-wrap gap-2">
                      {SCORES.map((s) => (
                        <label key={s} className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md border border-border px-3 text-fg has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/15 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-purple">
                          <input type="radio" name="score" value={s} defaultChecked={a?.score === s} required className="sr-only" />
                          <bdi>{s}</bdi>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-fg-subtle">{t("scoreScale")}</p>
                  </fieldset>
                  <label className={labelClass}>
                    {t("improveQuestion")}
                    <textarea name="improve" rows={3} maxLength={NOTE_MAX} defaultValue={a?.improve_note ?? ""} className={cn(inputClass, "h-auto py-2")} />
                  </label>
                  <label className={labelClass}>
                    {t("keepQuestion")}
                    <textarea name="keep" rows={3} maxLength={NOTE_MAX} defaultValue={a?.keep_note ?? ""} className={cn(inputClass, "h-auto py-2")} />
                  </label>
                  <p className="text-xs text-fg-subtle">{t("anonymousNote")}</p>
                  <button type="submit" className="btn btn-primary h-11 w-fit px-5 text-sm">
                    {a ? t("update") : t("send")}
                  </button>
                </ActionForm>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
