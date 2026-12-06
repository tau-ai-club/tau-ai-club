import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PixelIcon } from "@/components/home/pixel-icon";
import { isNewProject, type Project } from "@/lib/projects/types";
import { raisedPanelClass } from "@/components/admin/styles";
import { cn } from "@/lib/utils";

/**
 * A project card (the mock's look): cover or a pixel placeholder, name, one line, tools used, links to the live site and
 * GitHub, who built it, and how many found it useful. The name is the link, stretched over the card; the two outside
 * links sit above it (one tab stop each).
 */
export async function ProjectCard({
  project,
  coverSrc,
  photos,
  now,
}: {
  project: Project;
  coverSrc: string | null;
  photos: Map<string, string>;
  now: number;
}) {
  const t = await getTranslations("projects");
  const [first, ...rest] = project.builders;
  const fresh = isNewProject(project.created_at, now);
  const link = "relative z-10 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border-accent px-3 text-sm font-medium text-fg hover:bg-surface-hover";
  return (
    <article className={cn(raisedPanelClass, "group relative flex h-full flex-col overflow-hidden rounded-2xl focus-within:border-brand-purple hover:border-brand-purple")} data-testid="project-card" data-slug={project.slug}>
      <div className="relative grid aspect-[16/9] place-items-center bg-gradient-to-br from-brand-purple/40 to-bg-deep">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL (the bucket is private)
          <img src={coverSrc} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <PixelIcon glyph="proj" className="h-14 w-auto opacity-80" />
        )}
        {fresh && <span className="absolute end-3 top-3 rounded-full bg-brand-purple px-2.5 py-0.5 text-xs font-bold text-white">{t("newTag")}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <h3 className="text-xl leading-snug font-bold text-fg">
          <Link href={`/projects/${project.slug}`} prefetch={false} className="rounded-sm after:absolute after:inset-0 hover:text-brand-purple-softer" data-testid="project-link">
            <bdi>{project.title}</bdi>
          </Link>
        </h3>
        <p className="text-[0.9375rem] text-fg-muted">{project.tagline}</p>
        {project.tools.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label={t("toolsLabel")}>
            {project.tools.map((x) => (
              <li key={x} className="rounded-md border border-border-accent px-2 py-0.5 font-mono text-xs text-fg-muted">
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
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-sm text-fg-muted">
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex -space-x-2 rtl:space-x-reverse">
              {project.builders.slice(0, 3).map((b) => {
                const src = b.photo_url ? photos.get(b.photo_url) : null;
                return src ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed URL
                  <img key={b.id} src={src} alt="" className="size-7 rounded-full border border-bg object-cover" />
                ) : (
                  <span key={b.id} aria-hidden className="inline-flex size-7 items-center justify-center rounded-full border border-bg bg-brand-purple/40 text-xs font-bold text-fg">
                    {b.full_name.charAt(0)}
                  </span>
                );
              })}
            </span>
            <span className="min-w-0 truncate" data-testid="project-builders-line">
              {first ? t("builtBy", { name: first.full_name, more: rest.length }) : ""}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5" title={t("usefulCount", { n: project.vote_count })}>
            <PixelIcon glyph="like" className="h-3.5 w-auto" />
            <bdi className="font-mono">{project.vote_count}</bdi>
          </span>
        </div>
      </div>
    </article>
  );
}
