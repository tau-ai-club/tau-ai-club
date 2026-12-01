import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing, TIME_ZONE, type Locale } from "@/i18n/routing";
import { authEnabled } from "@/lib/supabase/config";
import { getAdminAccess, requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { CHECKLIST_PATH, differsFromDefault, getChecklistPeople, getChecklistSeason, israelDate, onlyHere, type StepView } from "@/lib/admin/checklist";
import { guideParam } from "@/lib/admin/guide";
import { loc } from "@/lib/event-format";
import { AdminHeader } from "@/components/admin/admin-header";
import { ChecklistScreen, type ScreenStep } from "@/components/admin/checklist/checklist-screen";
import { SessionPicker } from "@/components/admin/checklist/session-picker";
import { markStep, resetSession, saveSteps } from "../actions";
import { finishGuideItem } from "../../guide-actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/checklist/[eventId]">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "checklist" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
const nextDay = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * One session's checklist (DECISIONS 01.12; approved mocks founders-guide-01-12/checklist): the
 * session picker, the steps before and after, ticking, and editing the list. Founders, and the
 * site owner read-only; anyone else gets a 404.
 */
export default async function SessionChecklistPage({ params, searchParams }: PageProps<"/[locale]/admin/checklist/[eventId]">) {
  const { locale: lc, eventId } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled() || !UUID.test(eventId)) notFound();
  await requireFounder(`${CHECKLIST_PATH}/${eventId}`, { owner: true });
  const { founder } = await getAdminAccess();
  const supabase = await createClient();
  if (!supabase) notFound();
  const [season, people, t, ta, sp] = await Promise.all([getChecklistSeason(supabase), getChecklistPeople(supabase), getTranslations("checklist"), getTranslations("admin"), searchParams]);
  const item = season.sessions.find((s) => s.session.event.id === eventId);
  if (!item) notFound();
  const name = new Map(people.map((x) => [x.member_id, String(x.full_name ?? "").trim()]));
  const ev = item.session.event;
  const day = israelDate(ev.starts_at, TIME_ZONE);

  const meta = (s: StepView) => {
    if (!s.autoKey) return t("manual");
    const n = s.autoKey === "luma_before" ? item.session.info?.before_rows_total : null;
    return typeof n === "number" ? `${t("autoShort")} · ${t("registered", { n })}` : `${t("autoShort")} ${t(`autoWhen.${s.autoKey}`)}`;
  };
  const status = (s: StepView) => {
    const who = (id: string | null) => (id ? name.get(id) : null);
    if (s.state === "done") return [`${t("doneOn")} ${s.doneAt ? ddmm(israelDate(s.doneAt, TIME_ZONE)) : ""}`.trim(), who(s.doneBy)].filter(Boolean).join(" · ");
    if (s.state === "not_needed") return [t("stateNotNeeded"), who(s.markedBy)].filter(Boolean).join(" · ");
    const due = s.phase === "before" ? `${t("until")} ${ddmm(day)}` : t("dayAfter");
    return s.state === "late" ? `${t("stateLate")} · ${s.phase === "before" ? due : `${t("until")} ${ddmm(nextDay(day))}`}` : due;
  };
  const steps: ScreenStep[] = item.steps.map((s) => ({ ...s, onlyHere: onlyHere(s, season.template, item.own), meta: meta(s), status: status(s) }));
  const title = loc(ev, "title", locale) ?? "";

  return (
    <>
      {season.error && <AdminHeader title="" alert={ta("errorGeneric")} />}
      <ChecklistScreen
        eventId={ev.id}
        sessionName={`${title} (${ddmm(day)})`}
        steps={steps}
        people={people.filter((x) => x.is_founder || (x.jobs ?? []).length > 0).map((x) => ({ id: x.member_id, name: String(x.full_name ?? "").trim() }))}
        locale={locale}
        founder={founder}
        own={item.own}
        changed={differsFromDefault(item.steps, season.template, item.own)}
        guide={founder ? guideParam(sp.guide) : null}
        picker={
          <SessionPicker
            sessions={season.sessions.map((s) => ({ id: s.session.event.id, label: `${loc(s.session.event, "title", locale) ?? ""} · ${ddmm(israelDate(s.session.event.starts_at, TIME_ZONE))}`, next: s.session.next }))}
            current={ev.id}
            locale={locale}
            labels={{ prev: t("prevSession"), next: t("nextSession"), pick: t("pickSession") }}
          />
        }
        markStep={markStep}
        saveSteps={saveSteps}
        resetSession={resetSession}
        finishGuide={finishGuideItem}
      />
    </>
  );
}
