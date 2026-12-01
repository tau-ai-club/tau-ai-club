import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { authEnabled } from "@/lib/supabase/config";
import { requireFounder } from "@/lib/auth/viewer";
import { FoundersBoard } from "./board";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/tasks">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "founders" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * The founders' board on its own address, for when the management home becomes the overview.
 * Founders, and the site owner read-only (DECISIONS 01.12); anyone else gets a 404.
 */
export default async function FounderTasksPage({ params }: PageProps<"/[locale]/admin/tasks">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireFounder("/admin/tasks", { owner: true });
  return <FoundersBoard locale={locale} meId={viewer.member.id} />;
}
