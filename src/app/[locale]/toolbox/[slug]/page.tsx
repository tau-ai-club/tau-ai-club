import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowUpRight, ChevronLeft, ShieldCheck, Star } from "lucide-react";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { getNow } from "@/lib/events";
import { alternatesFor, shareMetadata } from "@/lib/seo";
import { getPublicTool } from "@/lib/toolbox/data";
import { isNewTool, parseGithubRepo } from "@/lib/toolbox/types";
import { authEnabled } from "@/lib/supabase/config";
import { raisedPanelClass } from "@/components/admin/styles";
import { CopyButton } from "@/components/toolbox/copy-button";
import { AddedBanner, ToolActions } from "@/components/toolbox/tool-actions";
import { KindChip, NewTag } from "@/components/toolbox/tool-card";
import { ToolExample } from "@/components/toolbox/tool-example";
import { cn } from "@/lib/utils";

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/toolbox/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const [tool, tm] = await Promise.all([getPublicTool(slug), getTranslations({ locale, namespace: "meta" })]);
  if (!tool) return {};
  const description = tool.why.length > 160 ? `${tool.why.slice(0, 157)}…` : tool.why;
  const path = `/toolbox/${slug}`;
  return {
    title: tool.title,
    description,
    alternates: alternatesFor(locale, path),
    ...shareMetadata({ locale, path, title: `${tool.title} · ${tm("siteName")}`, description, siteName: tm("siteName"), imageAlt: tm("ogAlt") }),
  };
}

const dateFmt = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jerusalem" }).format(new Date(iso));

/**
 * One item (look A): what it does and the example on the left; the sticky install card on the
 * right (command and a big copy button, the link to the source, the safety line, level, licence,
 * who added it, "שימושי" and save). Public and cached; members' actions are in a client island.
 * Everything a member wrote is plain text, escaped by React; links are http(s) (checked again here).
 */
export default async function ToolPage({ params }: PageProps<"/[locale]/toolbox/[slug]">) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!authEnabled()) notFound();
  const tool = await getPublicTool(slug);
  if (!tool) notFound();
  const t = await getTranslations("toolbox");
  const l = locale as Locale;
  const fresh = isNewTool(tool.created_at, getNow().getTime());
  const safeSource = tool.source_url && /^https?:\/\/[^\s<>"']+$/.test(tool.source_url) ? tool.source_url : null;
  const isGithub = safeSource ? parseGithubRepo(safeSource) !== null : false;
  const sourceLabel = safeSource ? safeSource.replace(/^https?:\/\//, "").replace(/\/$/, "") : "";
  const meta: [string, React.ReactNode][] = [
    [t("levelLabel"), t(`levels.${tool.level}`)],
    ...(tool.gh_repo ? ([[t("license"), tool.gh_license ?? t("noLicense")]] as [string, React.ReactNode][]) : []),
    ...(tool.gh_pushed_at ? ([[t("updated"), <bdi key="u">{dateFmt(tool.gh_pushed_at, l)}</bdi>]] as [string, React.ReactNode][]) : []),
    [t("addedOn"), <bdi key="a">{dateFmt(tool.created_at, l)}</bdi>],
  ];

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-site gap-6 px-4 pt-8 pb-20 sm:px-8 lg:pt-12" data-testid="tool-page">
        <Link href="/toolbox" className="inline-flex w-fit items-center gap-1 rounded-sm text-sm text-brand-purple-soft hover:underline">
          <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t("back")}
        </Link>
        <AddedBanner />
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 gap-6">
            <header className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {tool.topics.map((tp) => (
                  <span key={tp} className="rounded-md border border-border-strong px-2 py-0.5 text-xs text-fg-muted">
                    {t(`topics.${tp}`)}
                  </span>
                ))}
                {fresh && <NewTag label={t("newTag")} />}
                <KindChip kind={tool.kind} />
              </div>
              <h1 className="text-[clamp(2rem,6vw,3.25rem)] leading-[1.05] font-extrabold break-words text-fg" dir="auto" data-testid="tool-title-h1">
                {tool.title}
              </h1>
              <p className="max-w-[62ch] text-[1.0625rem] leading-relaxed text-fg-muted" dir="auto">
                {tool.why}
              </p>
            </header>
            {tool.example && (
              <section className="grid gap-2" aria-labelledby="tool-example-h">
                <h2 id="tool-example-h" className="text-lg font-bold text-fg">
                  {tool.kind === "lesson" ? t("whatItDoes") : t("exampleLabel")}
                </h2>
                <ToolExample text={tool.example} large />
              </section>
            )}
          </div>

          <aside className={cn(raisedPanelClass, "grid gap-4 rounded-2xl p-5 lg:sticky lg:top-6")} aria-label={t("installTitle")} data-testid="tool-install-card">
            {tool.install_text && (
              <section className="grid gap-3">
                <h2 className="text-lg font-bold text-fg">{tool.kind === "lesson" ? t("lessonTitle") : t("installTitle")}</h2>
                <pre dir="auto" className="m-0 rounded-xl border border-border-accent bg-bg-deep px-3.5 py-3 text-start font-mono text-[0.875rem] leading-relaxed break-words whitespace-pre-wrap text-fg" data-testid="tool-install-text">
                  {tool.install_text}
                </pre>
                <CopyButton text={tool.install_text} label={tool.kind === "lesson" ? t("copy") : undefined} />
              </section>
            )}
            {safeSource && (
              <a href={safeSource} target="_blank" rel="noopener noreferrer nofollow ugc" className="btn btn-ghost min-h-11 justify-between gap-2 px-4 text-sm" data-testid="tool-source-link">
                <span className="min-w-0 truncate">
                  {isGithub ? t("sourceGithub") : t("source")}
                </span>
                <ArrowUpRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
              </a>
            )}
            {safeSource && (
              <p className="-mt-2 truncate text-xs text-fg-subtle" dir="ltr" title={safeSource}>
                {sourceLabel}
              </p>
            )}
            {tool.gh_stars !== null && (
              <p className="flex items-center gap-1.5 text-sm text-fg-muted" data-testid="tool-stars">
                <Star aria-hidden className="size-4 text-brand-purple-soft" />
                {t("stars", { n: tool.gh_stars })}
              </p>
            )}
            <p className="flex gap-2.5 rounded-xl border border-dashed border-border-strong p-3 text-[0.8125rem] leading-relaxed text-fg-muted">
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-purple-soft" />
              {t("safety")}
            </p>
            <dl className="grid gap-2.5 text-sm">
              {meta.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 border-b border-border pb-2">
                  <dt className="text-fg-subtle">{k}</dt>
                  <dd className="text-fg">{v}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-fg-subtle">{t("addedByLabel")}</dt>
                <dd className="text-fg" dir="auto" data-testid="tool-added-by">
                  {tool.added_by_name}
                </dd>
              </div>
            </dl>
            <ToolActions id={tool.id} slug={tool.slug} votes={tool.vote_count} />
          </aside>
        </div>
      </div>
    </div>
  );
}
