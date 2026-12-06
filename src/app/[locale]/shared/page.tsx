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
import { getMembersShelf } from "@/lib/members/linkedin";
import { isNewLink, israelDay } from "@/lib/members/linkedin-new";
import { signPhotos } from "@/lib/members/photos";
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
  const [t, tb, ti, td, tp, viewer] = await Promise.all([
    getTranslations("shared"),
    getTranslations("toolbox"),
    getTranslations("initiatives"),
    getTranslations("directory"),
    getTranslations("profile"),
    getViewer(),
  ]);
  const isMember = viewer.kind === "member";
  const now = getNow();
  const [{ tools }, supabase] = await Promise.all([getPublicTools(), isMember ? createClient() : Promise.resolve(null)]);

  const projects = supabase ? ((await getProjects(supabase)) ?? []) : [];
  const media = supabase && projects.length ? await signProjectMedia(supabase, projects.slice(0, SHELF_MAX)) : { covers: new Map<string, string>(), photos: new Map<string, string>() };
  const initiatives = supabase ? ((await getInitiatives(supabase)) ?? []).filter((i) => i.status === "published") : [];
  const roster = supabase && isMember ? ((await getMembersShelf(supabase, viewer.member.id)) ?? []) : [];
  const photos = supabase && roster.length ? await signPhotos(supabase, roster.slice(0, SHELF_MAX).map((m) => m.photo_url)) : new Map<string, string>();
  const today = israelDay(now);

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
  const glyph = (g: "proj" | "tool" | "ini" | "people") => <PixelIcon glyph={g} className="h-6 w-auto" />;

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-10 pb-20 sm:px-8 lg:pt-14" data-testid="shared-page">
        <ContentIntro eyebrow={<Eyebrow he={t("eyebrow")} en={t("eyebrow")} />} title={t("title")} body={t("lead")} />
        <SharedTabsBar />

        <div className="grid grid-cols-[minmax(0,1fr)] gap-12">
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

          <Shelf id="members" title={td("nav")} count={isMember ? roster.length : null} icon={glyph("people")} allHref="/members">
            {!isMember
              ? locked
              : roster.length === 0
                ? empty
                : roster.slice(0, SHELF_MAX).map((m) => {
                    const fresh = !!m.linkedin && isNewLink(m.added_on, today);
                    const src = m.photo_url ? photos.get(m.photo_url) : null;
                    return (
                      <li key={m.id}>
                        <div className={`${cardCls} items-center text-center`} data-testid="shelf-member">
                          {src ? (
                            // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed URL, same as the directory
                            <img src={src} alt="" className="size-20 rounded-full object-cover" />
                          ) : (
                            <span aria-hidden className="inline-flex size-20 items-center justify-center rounded-full bg-brand-purple/30 text-3xl font-bold text-fg">
                              {m.full_name.charAt(0)}
                            </span>
                          )}
                          <h3 className="text-lg font-bold text-fg">
                            <Link href={`/members/${m.id}`} prefetch={false} className="rounded-sm after:absolute after:inset-0 hover:text-brand-purple-softer">
                              <bdi>{m.full_name}</bdi>
                            </Link>
                          </h3>
                          <p className="text-sm text-fg-muted">{[m.year ? tp("yearN", { n: m.year }) : null, m.faculty].filter(Boolean).join(" · ")}</p>
                          {fresh && <span className="rounded-full bg-brand-purple px-2.5 py-0.5 text-xs font-semibold text-fg">{t("newOnLinkedin")}</span>}
                        </div>
                      </li>
                    );
                  })}
          </Shelf>
        </div>
      </div>
    </div>
  );
}
