import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { ToolForm } from "@/components/toolbox/tool-form";
import { TOOL_TOPICS, type ToolTopic } from "@/lib/toolbox/types";
import { addTool } from "../actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/toolbox/new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "toolbox" });
  return { title: t("formTitleNew"), robots: { index: false, follow: false } };
}

/** Add a tool or a guide (DECISIONS 04.12): signed-in members; it goes live at once. */
export default async function NewToolPage({ params, searchParams }: PageProps<"/[locale]/toolbox/new">) {
  const { locale } = await params;
  const { topic } = await searchParams;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  await requireMember("/toolbox/new");
  const t = await getTranslations("toolbox");
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="tool-new-page">
      <ContentIntro eyebrow={<Eyebrow he={t("title")} en={t("title")} />} title={t("formTitleNew")} body={t("formLead")} />
      <ToolForm action={addTool} cancelHref="/toolbox" defaultTopic={typeof topic === "string" && (TOOL_TOPICS as readonly string[]).includes(topic) ? (topic as ToolTopic) : undefined} />
    </div>
  );
}
