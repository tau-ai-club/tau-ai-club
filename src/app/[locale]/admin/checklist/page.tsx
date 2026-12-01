import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import { authEnabled } from "@/lib/supabase/config";
import { requireFounder } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { CHECKLIST_PATH, getChecklistSeason } from "@/lib/admin/checklist";
import { guideParam } from "@/lib/admin/guide";
import { AdminHeader } from "@/components/admin/admin-header";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/checklist">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "checklist" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * "צ׳קליסט מפגש" in the menu: straight to the next session's checklist (the last one once the season
 * is over); the picker there moves between sessions. Founders and the site owner only.
 */
export default async function ChecklistPage({ params, searchParams }: PageProps<"/[locale]/admin/checklist">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  await requireFounder(CHECKLIST_PATH, { owner: true });
  const supabase = await createClient();
  const t = await getTranslations("checklist");
  if (!supabase) return <AdminHeader title={t("sessionTitle")} alert={t("errorGeneric")} />;
  const [season, sp] = await Promise.all([getChecklistSeason(supabase), searchParams]);
  const target = season.sessions.find((s) => s.session.next) ?? season.sessions.at(-1);
  if (!target) return <AdminHeader title={t("sessionTitle")} body={t("noSessions")} />;
  const guide = guideParam(sp.guide);
  redirect({ href: `${CHECKLIST_PATH}/${target.session.event.id}${guide ? `?guide=${guide}` : ""}`, locale });
}
