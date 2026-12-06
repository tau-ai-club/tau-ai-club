import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getMemberDirectory } from "@/lib/members/directory";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { ProjectForm } from "@/components/projects/project-form";
import { addProject } from "../actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/projects/new">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "projects" });
  return { title: t("formTitleNew"), robots: { index: false, follow: false } };
}

/** Add a project (DECISIONS 06.12): members only; it goes live at once. */
export default async function NewProjectPage({ params }: PageProps<"/[locale]/projects/new">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireMember("/projects/new");
  const t = await getTranslations("projects");
  const supabase = await createClient();
  const everyone = supabase ? ((await getMemberDirectory(supabase)) ?? []) : [];
  const members = everyone.filter((m) => m.id !== viewer.member.id).map((m) => ({ id: m.id, name: m.full_name }));
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="project-new-page">
      <ContentIntro eyebrow={<Eyebrow he={t("eyebrow")} en={t("eyebrow")} />} title={t("formTitleNew")} body={t("formLead")} />
      <ProjectForm action={addProject} cancelHref="/projects" members={members} />
    </div>
  );
}
