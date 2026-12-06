import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getMemberDirectory } from "@/lib/members/directory";
import { getProjects, signProjectMedia } from "@/lib/projects/data";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { ProjectForm } from "@/components/projects/project-form";
import { updateProject } from "../../actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/projects/[slug]/edit">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "projects" });
  return { title: t("formTitleEdit"), robots: { index: false, follow: false } };
}

/** Edit a project: any builder (the database refuses everyone else; others get the not-found page). */
export default async function EditProjectPage({ params }: PageProps<"/[locale]/projects/[slug]/edit">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireMember(`/projects/${slug}/edit`);
  const supabase = await createClient();
  if (!supabase || !/^project-[a-z0-9]{10}$/.test(slug)) notFound();
  const project = (await getProjects(supabase, { slug }))?.[0];
  if (!project || !project.i_builder) notFound();
  const t = await getTranslations("projects");
  const { covers } = await signProjectMedia(supabase, [project]);
  const everyone = (await getMemberDirectory(supabase)) ?? [];
  const members = everyone.filter((m) => m.id !== viewer.member.id).map((m) => ({ id: m.id, name: m.full_name }));
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="project-edit-page">
      <ContentIntro eyebrow={<Eyebrow he={t("eyebrow")} en={t("eyebrow")} />} title={t("formTitleEdit")} body={t("formLeadEdit")} />
      <ProjectForm action={updateProject} cancelHref={`/projects/${slug}`} members={members} project={project} coverSrc={project.cover_path ? (covers.get(project.cover_path) ?? null) : null} selfId={viewer.member.id} />
    </div>
  );
}
