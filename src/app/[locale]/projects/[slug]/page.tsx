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
import { isNewProject } from "@/lib/projects/types";
import { PixelIcon } from "@/components/home/pixel-icon";
import { ProjectActions } from "@/components/projects/project-actions";
import { SharedTabsBar } from "@/components/shared/shared-tabs-server";

export async function generateMetadata({ params }: PageProps<"/[locale]/projects/[slug]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "projects" });
  // Members only: the project's name is not put in the title or any metadata.
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** A project's page: the longer description, links, who built it, and the member actions (like, report, edit, hide). */
export default async function ProjectPage({ params, searchParams }: PageProps<"/[locale]/projects/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  await requireMember(`/projects/${slug}`);
  const sp = await searchParams;
  const supabase = await createClient();
  if (!supabase || !/^project-[a-z0-9]{10}$/.test(slug)) notFound();
  const project = (await getProjects(supabase, { slug }))?.[0];
  if (!project) notFound();
  const t = await getTranslations("projects");
  const { covers, photos } = await signProjectMedia(supabase, [project]);
  const cover = project.cover_path ? covers.get(project.cover_path) : null;
  const link = "inline-flex min-h-10 items-center gap-2 rounded-md border border-border-accent px-4 text-sm font-medium text-fg hover:bg-surface-hover";
  const fresh = isNewProject(project.created_at, getNow().getTime());

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="project-page" data-slug={project.slug}>
      <SharedTabsBar />
      {sp.added === "1" && (
        <p role="status" className="rounded-lg border border-border-accent bg-brand-purple/15 px-4 py-3 text-fg" data-testid="project-added-banner">
          {t("addedBanner")}
        </p>
      )}
      {project.status === "hidden" && (
        <p role="status" className="rounded-lg border border-border bg-bg-raised px-4 py-3 text-fg-muted" data-testid="project-hidden-note">
          {t("hiddenNote")}
        </p>
      )}
      <Link href="/projects" className="w-fit text-sm text-brand-purple-soft hover:underline">
        {t("backToList")}
      </Link>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL (the bucket is private)
        <img src={cover} alt="" className="aspect-[16/9] w-full rounded-2xl border border-border object-cover" />
      )}
      <header className="grid gap-3">
        <h1 className="flex flex-wrap items-center gap-3 text-[clamp(2rem,6vw,3rem)] leading-[1.05] font-extrabold text-fg">
          <bdi>{project.title}</bdi>
          {fresh && <span className="rounded-full bg-brand-purple px-3 py-1 text-sm font-bold text-white">{t("newTag")}</span>}
        </h1>
        <p className="max-w-[62ch] text-[1.0625rem] text-fg-muted">{project.tagline}</p>
      </header>
      {project.tools.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("toolsLabel")} data-testid="project-tools-list">
          {project.tools.map((x) => (
            <li key={x} className="rounded-md border border-border-accent px-2.5 py-1 font-mono text-sm text-fg-muted">
              {x}
            </li>
          ))}
        </ul>
      )}
      {(project.github_url || project.live_url) && (
        <div className="flex flex-wrap gap-2">
          {project.github_url && (
            <a href={project.github_url} target="_blank" rel="noopener noreferrer" className={link} data-testid="project-github-link">
              <PixelIcon glyph="github" className="h-4 w-auto" />
              GitHub
              <span className="sr-only"> {t("opensInNewTab")}</span>
            </a>
          )}
          {project.live_url && (
            <a href={project.live_url} target="_blank" rel="noopener noreferrer" className={link} data-testid="project-live-link">
              <PixelIcon glyph="live" className="h-4 w-auto" />
              {t("liveSite")}
              <span className="sr-only"> {t("opensInNewTab")}</span>
            </a>
          )}
        </div>
      )}
      {project.description && (
        <p dir="auto" className="max-w-[68ch] whitespace-pre-line text-[1.0625rem] leading-relaxed text-fg" data-testid="project-description-text">
          {project.description}
        </p>
      )}
      <section aria-labelledby="builders-h" className="grid gap-3">
        <h2 id="builders-h" className="flex items-center gap-2 text-lg font-bold text-fg">
          <PixelIcon glyph="cobuild" className="h-5 w-auto" />
          {t("buildersTitle")}
        </h2>
        <ul className="flex flex-wrap gap-3" data-testid="project-builders-list">
          {project.builders.map((b) => {
            const src = b.photo_url ? photos.get(b.photo_url) : null;
            return (
              <li key={b.id}>
                <Link href={`/members/${b.id}`} prefetch={false} className="inline-flex items-center gap-2 rounded-full border border-border-strong py-1 ps-1 pe-4 text-fg hover:border-border-accent">
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed URL
                    <img src={src} alt="" className="size-8 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-full bg-brand-purple/40 text-sm font-bold">
                      {b.full_name.charAt(0)}
                    </span>
                  )}
                  <bdi>{b.full_name}</bdi>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <ProjectActions id={project.id} slug={project.slug} votes={project.vote_count} voted={project.i_voted} builder={project.i_builder} />
    </div>
  );
}
