import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getNow } from "@/lib/events";
import { alternatesFor, shareMetadata } from "@/lib/seo";
import { getPublicTools } from "@/lib/toolbox/data";
import { authEnabled } from "@/lib/supabase/config";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { ToolHome } from "@/components/toolbox/tool-home";
import { SharedTabsBar } from "@/components/shared/shared-tabs-server";

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/toolbox">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, tm] = await Promise.all([getTranslations({ locale, namespace: "toolbox" }), getTranslations({ locale, namespace: "meta" })]);
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: alternatesFor(locale, "/toolbox"),
    ...shareMetadata({ locale, path: "/toolbox", title: `${t("metaTitle")} · ${tm("siteName")}`, description: t("metaDescription"), siteName: tm("siteName"), imageAlt: tm("ogAlt") }),
  };
}

/**
 * ארגז הכלים / Toolbox (DECISIONS 04.12, look A "הספרייה"): public, read from the database with the
 * cookie-less client so the page stays cached (ISR). Members add items; guests read, copy and open
 * the source. The signed-in actions live in small client islands, never here.
 */
export default async function ToolboxPage({ params }: PageProps<"/[locale]/toolbox">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // The Toolbox lives in the database: without the members area there is nothing to show.
  if (!authEnabled()) notFound();
  const t = await getTranslations("toolbox");
  const { tools, available } = await getPublicTools();
  const now = getNow().getTime();

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="toolbox-page">
        <SharedTabsBar />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0 flex-1 basis-[28rem]">
            <ContentIntro eyebrow={<Eyebrow he={t("title")} en={t("title")} />} title={t("homeTitle")} body={t("homeLead")} />
          </div>
          <Link href="/toolbox/new" className="btn btn-primary h-12 gap-2 px-6 text-base" data-testid="toolbox-add">
            <Plus aria-hidden className="size-[18px]" />
            {t("add")}
          </Link>
        </div>
        {available ? <ToolHome tools={tools} now={now} /> : <p className="rounded-lg border border-border p-6 text-fg-muted">{t("unavailable")}</p>}
      </div>
    </div>
  );
}
