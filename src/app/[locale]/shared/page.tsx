import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { alternatesFor } from "@/lib/seo";
import { getNow } from "@/lib/events";
import { loc } from "@/lib/event-format";
import { getPublicTools } from "@/lib/toolbox/data";
import { getViewer } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getProjects, signProjectMedia } from "@/lib/projects/data";
import { ProjectCard } from "@/components/projects/project-card";
import { getInitiatives } from "@/lib/initiatives";
import { ContentIntro, Eyebrow } from "@/components/content/content-bits";
import { PixelIcon } from "@/components/home/pixel-icon";
import { SharedTabsBar } from "@/components/shared/shared-tabs-server";
import { Shelf } from "@/components/shared/shelf";
import { ToolCard } from "@/components/toolbox/tool-card";
import { raisedPanelClass } from "@/components/admin/styles";
import { BidiText } from "@/components/events/bidi-text";

export async function generateMetadata({ params }: PageProps<"/[locale]/shared">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "shared" });
  // No member data in the metadata: the page is the same for a guest and a member here.
  return { title: t("metaTitle"), alternates: alternatesFor(locale, "/shared") };
}

const SHELF_MAX = 10;
const cardCls = `${raisedPanelClass} relative flex h-full flex-col gap-3 rounded-2xl p-5`;

/**
 * אזור שיתופי / Shared area, the hub (DECISIONS 06.12, F2 "מדפים"): one shelf per section, each scrolling
 * sideways, the page scrolling down between shelves. Dynamic (it reads the session): a guest gets the public
 * Toolbox shelf and a "members only" card on the others; a member gets the latest of each, read with their own
 * session so RLS decides what comes back. Only names, pictures and titles go on the shelves, never contact data.
 */
export default async function SharedAreaPage({ params }: PageProps<"/[locale]/shared">) {
  const { locale: lc } = await params;
  if (!hasLocale(routing.locales, lc)) notFound();
  const locale = lc as Locale;
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const [t, tb, ti, viewer] = await Promise.all([
    getTranslations("shared"),
    getTranslations("toolbox"),
    getTranslations("initiatives"),
    getViewer(),
  ]);
  const isMember = viewer.kind === "member";
  const now = getNow();
  const [{ tools }, supabase] = await Promise.all([getPublicTools(), isMember ? createClient() : Promise.resolve(null)]);

  const projects = supabase ? ((await getProjects(supabase)) ?? []) : [];
  const media = supabase && projects.length ? await signProjectMedia(supabase, projects.slice(0, SHELF_MAX)) : { covers: new Map<string, string>(), photos: new Map<string, string>() };
  const initiatives = supabase ? ((await getInitiatives(supabase)) ?? []).filter((i) => i.status === "published") : [];

  const locked = (
    <li key="locked">
      <div className={cardCls} data-testid="shelf-locked">
        <PixelIcon glyph="lock" className="h-5 w-auto" />
        <p className="text-fg-muted">{t("lockedShelf")}</p>
        <Link href="/login?next=%2Fshared" className="btn btn-ghost mt-auto w-fit" prefetch={false}>
          {t("lockedLogin")}
        </Link>
      </div>
    </li>
  );
  const empty = (
    <li key="empty">
      <div className={cardCls}>
        <p className="text-fg-muted">{t("emptyShelf")}</p>
      </div>
    </li>
  );
  const glyph = (g: "proj" | "tool" | "ini") => <PixelIcon glyph={g} className="h-6 w-auto" />;

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="shared-page">
        <ContentIntro eyebrow={<Eyebrow he={t("eyebrow")} en={t("eyebrow")} />} title={t("title")} body={t("lead")} />
        <SharedTabsBar />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-12">
          <Shelf id="initiatives" title={ti("nav")} count={isMember ? initiatives.length : null} icon={glyph("ini")} allHref="/initiatives">
            {!isMember
              ? locked
              : initiatives.length === 0
                ? empty
                : initiatives.slice(0, SHELF_MAX).map((i) => (
                    <li key={i.id}>
                      <article className={cardCls} data-testid="shelf-initiative">
                        <span className="w-fit rounded-md border border-border-accent px-2 py-0.5 text-xs font-medium text-brand-purple-soft">
                          {i.kind === "club" ? t("kindClub") : t("kindMember")}
                        </span>
                        <h3 className="text-lg leading-snug font-bold text-fg">
                          <Link href={`/initiatives/${i.id}`} prefetch={false} className="rounded-sm after:absolute after:inset-0 hover:text-brand-purple-softer">
                            <BidiText text={loc(i, "title", locale) ?? ""} />
                          </Link>
                        </h3>
                        {loc(i, "summary", locale) && <p className="line-clamp-3 text-[0.9375rem] text-fg-muted">{loc(i, "summary", locale)}</p>}
                        <p className="mt-auto text-sm text-fg-subtle">{t("joinedN", { n: i.joined_count })}</p>
                      </article>
                    </li>
                  ))}
          </Shelf>

          <Shelf id="projects" title={t("tabProjects")} count={isMember ? projects.length : null} icon={glyph("proj")} allHref="/projects">
            {!isMember
              ? locked
              : projects.length === 0
                ? [
                    <li key="empty">
                      <div className={cardCls} data-testid="shelf-projects-empty">
                        <p className="text-fg-muted">{t("projectsEmpty")}</p>
                        <Link href="/projects/new" prefetch={false} className="btn btn-primary mt-auto w-fit">
                          {t("addProject")}
                        </Link>
                      </div>
                    </li>,
                  ]
                : projects.slice(0, SHELF_MAX).map((p) => (
                    <li key={p.id}>
                      <ProjectCard project={p} coverSrc={p.cover_path ? (media.covers.get(p.cover_path) ?? null) : null} photos={media.photos} now={now.getTime()} />
                    </li>
                  ))}
          </Shelf>

          <Shelf id="toolbox" title={tb("nav")} count={tools.length} icon={glyph("tool")} allHref="/toolbox">
            {tools.length === 0
              ? empty
              : tools.slice(0, SHELF_MAX).map((tool) => (
                  <li key={tool.id}>
                    <ToolCard tool={tool} now={now.getTime()} />
                  </li>
                ))}
          </Shelf>
        </div>
      </div>
    </div>
  );
}
