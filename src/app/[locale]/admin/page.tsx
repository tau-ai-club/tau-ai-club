import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getAdminAccess, requireAdmin } from "@/lib/auth/viewer";
import { guideParam } from "@/lib/admin/guide";
import { ManageHome as HomeView } from "./home";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("eyebrow"), robots: { index: false, follow: false } };
}

/**
 * The home of the one management area (DECISIONS 01.12): idea 4, "squares" (./home). Another home
 * view is one import away (`HomeView`); the founders' board itself lives at /admin/tasks.
 * Founders and the site owner (read-only) see it. An editor goes straight to their own job; anyone
 * else gets requireAdmin's answer (guests to log-in, members a 404).
 */
export default async function AdminHome({ params, searchParams }: PageProps<"/[locale]/admin">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  const viewer = await requireAdmin("/admin", "any");
  const access = await getAdminAccess();
  if (!access.board) redirect({ href: access.material ? "/admin/content" : access.pair ? "/admin/pair" : access.attendance ? "/admin/attendance" : access.photos ? "/admin/photos" : access.tools ? "/admin/toolbox" : "/admin/feedback", locale });
  if (viewer.kind !== "member") notFound();
  const guide = guideParam((await searchParams).guide);
  return <HomeView locale={locale} meId={viewer.member.id} firstName={viewer.member.firstName} guide={guide === "home" || guide === "task" ? guide : null} />;
}
