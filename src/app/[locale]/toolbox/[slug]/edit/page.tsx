import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { authEnabled } from "@/lib/supabase/config";
import { TOOL_COLUMNS, type Tool } from "@/lib/toolbox/types";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { ToolForm } from "@/components/toolbox/tool-form";
import { updateTool } from "../../actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/toolbox/[slug]/edit">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "toolbox" });
  return { title: t("formTitleEdit"), robots: { index: false, follow: false } };
}

/**
 * Edit an item: its owner, or the tools job (founders and the owner too). The page only decides
 * whether to show the form; tool_update checks the caller in the database.
 */
export default async function EditToolPage({ params }: PageProps<"/[locale]/toolbox/[slug]/edit">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled() || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) notFound();
  const viewer = await requireMember(`/toolbox/${slug}/edit`);
  const supabase = await createClient();
  if (!supabase) notFound();
  const { data } = await supabase.from("tools").select(`${TOOL_COLUMNS}, added_by`).eq("slug", slug).maybeSingle();
  const tool = data as (Tool & { added_by: string | null }) | null;
  if (!tool) notFound();
  if (viewer.kind === "member" && tool.added_by !== viewer.member.id) {
    const { data: job } = await supabase.rpc("has_tools_job");
    if (job !== true) notFound();
  }
  const t = await getTranslations("toolbox");
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="tool-edit-page">
      <ContentIntro eyebrow={<Eyebrow he={t("title")} en={t("title")} />} title={t("formTitleEdit")} body={tool.title} />
      <ToolForm action={updateTool} tool={tool} cancelHref={`/toolbox/${slug}`} />
    </div>
  );
}
