import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { getNow } from "@/lib/events";
import { requireMember } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getProjects, signProjectMedia } from "@/lib/projects/data";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { PixelIcon } from "@/components/home/pixel-icon";
import { ProjectCard } from "@/components/projects/project-card";
import { SharedTabsBar } from "@/components/shared/shared-tabs-server";
import { cn } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/[locale]/projects">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "projects" });
  // Members only: no project name goes into the metadata.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** פרויקטים / Projects (DECISIONS 06.12): members only, live at once. Dynamic (reads the session); RLS decides what comes back. */
export default async function ProjectsPage({ params, searchParams }: PageProps<"/[locale]/projects">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const viewer = await requireMember("/projects");
  const sp = await searchParams;
  const mineOnly = sp.filter === "mine";
  const [t, supabase] = await Promise.all([getTranslations("projects"), createClient()]);
  const projects = supabase ? await getProjects(supabase, mineOnly ? { member: viewer.member.id } : {}) : null;
  const { covers, photos } = supabase && projects?.length ? await signProjectMedia(supabase, projects) : { covers: new Map<string, string>(), photos: new Map<string, string>() };
  const now = getNow().getTime();
  const chip = (on: boolean) => cn("inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium", on ? "border-brand-purple bg-brand-purple/25 text-fg" : "border-border-strong text-fg-muted hover:text-fg");

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="projects-page">
        <SharedTabsBar />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0 flex-1 basis-[28rem]">
            <ContentIntro eyebrow={<Eyebrow he={t("eyebrow")} en={t("eyebrow")} />} title={t("title")} body={t("lead")} />
          </div>
          <Link href="/projects/new" className="btn btn-primary h-12 gap-2 px-6 text-base" data-testid="project-add">
            <PixelIcon glyph="add" className="h-[18px] w-auto" />
            {t("add")}
          </Link>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("filterLabel")}>
          <Link href="/projects" className={chip(!mineOnly)} aria-current={!mineOnly ? "page" : undefined} data-testid="projects-filter-all">
            {t("filterAll")}
          </Link>
          <Link href="/projects?filter=mine" className={chip(mineOnly)} aria-current={mineOnly ? "page" : undefined} data-testid="projects-filter-mine">
            {t("filterMine")}
          </Link>
        </div>
        {projects === null ? (
          <p className="rounded-lg border border-border p-6 text-fg-muted">{t("unavailable")}</p>
        ) : projects.length === 0 ? (
          <p className="rounded-lg border border-border p-6 text-fg-muted" data-testid="projects-empty">
            {mineOnly ? t("emptyMine") : t("empty")}
          </p>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="projects-grid">
            {projects.map((p) => (
              <li key={p.id} className="min-w-0" data-copy="data">
                <ProjectCard project={p} coverSrc={p.cover_path ? (covers.get(p.cover_path) ?? null) : null} photos={photos} now={now} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
