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
import { guideSteps, isNewTool, parseGithubRepo, readMinutes } from "@/lib/toolbox/types";
import { authEnabled } from "@/lib/supabase/config";
import { raisedPanelClass } from "@/components/admin/styles";
import { CopyButton } from "@/components/toolbox/copy-button";
import { AddedBanner, ToolActions } from "@/components/toolbox/tool-actions";
import { KindChip, NewTag } from "@/components/toolbox/tool-card";
import { BeforeAfter } from "@/components/toolbox/before-after";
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

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className={cn(raisedPanelClass, "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-2xl p-4 sm:p-5")} data-testid="tool-step">
      <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-brand-purple font-mono text-lg font-bold text-white">
        {n}
      </span>
      <div className="grid min-w-0 content-start gap-3">
        <h2 className="text-xl font-bold text-fg">{title}</h2>
        {children}
      </div>
    </li>
  );
}

/**
 * One item (look C "המדריך", DECISIONS 04.12): a guide in three steps. For a tool: copy it (the command
 * and a big copy button), paste it (where, and the link to the source with its real host), try it (the
 * before / after of what it did). For a short guide: its paragraphs are the steps, and a prompt to
 * copy comes last. Public and cached; the member's actions are in a client island. Everything a member
 * wrote is plain text, escaped by React; links are http(s) (checked again here).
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
  let host = "";
  try {
    host = safeSource ? new URL(safeSource).hostname : "";
  } catch {
    host = "";
  }
  const isGithub = safeSource ? parseGithubRepo(safeSource) !== null : false;
  const lesson = tool.kind === "lesson";
  const steps = guideSteps(tool.example);
  const hasBA = Boolean((tool.before_path && tool.after_path) || (tool.before_text && tool.after_text));

  const sourceLink = safeSource && (
    <div className="grid gap-1.5">
      <a href={safeSource} target="_blank" rel="ugc nofollow noopener noreferrer" className="btn btn-ghost min-h-11 w-fit gap-2 px-4 text-sm" data-testid="tool-source-link">
        {isGithub ? t("sourceGithub") : t("source")}
        <ArrowUpRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
      </a>
      <p className="truncate text-xs text-fg-subtle" dir="ltr" title={host} data-testid="tool-source-host">
        {host}
      </p>
    </div>
  );
  const copyBox = tool.install_text && (
    <div className="grid gap-3">
      <pre dir="auto" className="m-0 rounded-xl border border-border-accent bg-bg-deep px-3.5 py-3 text-start font-mono text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-fg" data-testid="tool-install-text">
        {tool.install_text}
      </pre>
      <CopyButton text={tool.install_text} label={lesson ? t("copy") : undefined} className="sm:w-fit sm:min-w-64" />
      <p className="flex gap-2 text-[0.8125rem] leading-relaxed text-fg-muted" data-testid="tool-unreviewed">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-purple-soft" />
        {t("unreviewed")}
      </p>
    </div>
  );

  return (
    <div className="relative isolate">
      <div className="mx-auto grid max-w-4xl gap-6 px-4 pt-8 pb-20 sm:px-8 lg:pt-12" data-testid="tool-page">
        <Link href="/toolbox" className="inline-flex w-fit items-center gap-1 rounded-sm text-sm text-brand-purple-soft hover:underline">
          <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t("back")}
        </Link>
        <AddedBanner />
        <header className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <KindChip kind={tool.kind} />
            {fresh && <NewTag label={t("newTag")} />}
            <span className="rounded-md border border-border-strong px-2 py-0.5 text-xs text-fg-muted">{t(`levels.${tool.level}`)}</span>
            {tool.topics.map((tp) => (
              <span key={tp} className="rounded-md border border-border-strong px-2 py-0.5 text-xs text-fg-muted">
                {t(`topics.${tp}`)}
              </span>
            ))}
            {lesson && <span className="text-xs text-fg-subtle">{t("readMin", { n: readMinutes(tool.example, tool.install_text, tool.why) })}</span>}
          </div>
          <h1 className="text-[clamp(2rem,6vw,3.25rem)] leading-[1.05] font-extrabold break-words text-fg" dir="auto" data-testid="tool-title-h1">
            {tool.title}
          </h1>
          <p className="max-w-[62ch] text-[1.0625rem] leading-relaxed text-fg-muted" dir="auto">
            {tool.why}
          </p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-subtle">
            <span>
              {t("addedByLabel")} <bdi className="text-fg-muted" dir="auto" data-testid="tool-added-by">{tool.added_by_name}</bdi>
            </span>
            <bdi>{dateFmt(tool.created_at, l)}</bdi>
            {tool.gh_stars !== null && (
              <span className="inline-flex items-center gap-1.5" data-testid="tool-stars">
                <Star aria-hidden className="size-4 text-brand-purple-soft" />
                {t("stars", { n: tool.gh_stars })}
              </span>
            )}
            {tool.gh_repo && <span>{t("license")}: {tool.gh_license ?? t("noLicense")}</span>}
            {tool.gh_pushed_at && (
              <span>
                {t("updated")} <bdi>{dateFmt(tool.gh_pushed_at, l)}</bdi>
              </span>
            )}
          </p>
          <ToolActions id={tool.id} slug={tool.slug} votes={tool.vote_count} />
        </header>

        <ol className="grid gap-4" data-testid="tool-steps">
          {lesson ? (
            <>
              {steps.map((p, i) => (
                <Step key={i} n={i + 1} title={t("stepNo", { n: i + 1 })}>
                  <p dir="auto" className="m-0 text-[1.0625rem] leading-relaxed break-words whitespace-pre-wrap text-fg-muted">
                    {p}
                  </p>
                </Step>
              ))}
              {tool.install_text && (
                <Step n={steps.length + 1} title={t("guideCopyStep")}>
                  {copyBox}
                </Step>
              )}
            </>
          ) : (
            <>
              <Step n={1} title={t("stepCopy")}>
                {copyBox || (
                  <>
                    <p className="m-0 text-fg-muted">{t("pasteBodyNoInstall")}</p>
                    {sourceLink}
                  </>
                )}
              </Step>
              <Step n={2} title={t("stepPaste")}>
                <p className="m-0 text-fg-muted">{tool.install_text ? t("pasteBody") : t("pasteBodyNoInstall")}</p>
                {tool.install_text && sourceLink}
                <p className="flex gap-2 text-[0.8125rem] leading-relaxed text-fg-muted">
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-purple-soft" />
                  {t("safety")}
                </p>
              </Step>
              <Step n={3} title={t("stepTry")}>
                <p className="m-0 text-fg-muted">{t("tryBody")}</p>
                {hasBA && (
                  <BeforeAfter
                    title={tool.title}
                    before={{ path: tool.before_path, text: tool.before_text }}
                    after={{ path: tool.after_path, text: tool.after_text }}
                  />
                )}
              </Step>
            </>
          )}
        </ol>
      </div>
    </div>
  );
}
