"use client";

import { useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, GitPullRequest, GraduationCap, Boxes, PenLine, Palette, Plus, Search, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { raisedPanelClass, inputClass } from "@/components/admin/styles";
import { KindChip, NewTag, ToolCard } from "@/components/toolbox/tool-card";
import { TOOL_TOPICS, isNewTool, readMinutes, type Tool, type ToolTopic } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

const TOPIC_ICON: Record<ToolTopic, typeof Sparkles> = {
  "ui-ux": Palette,
  "code-review": GitPullRequest,
  "app-review": ShieldCheck,
  writing: PenLine,
  studying: GraduationCap,
  research: Search,
  automation: Zap,
  other: Boxes,
};
const FEW = 4;
const SHELF = 8;

/**
 * The Toolbox home, look C "המדריך" (DECISIONS 04.12): it starts with "What do you need help with?"
 * (a tile per topic; an empty topic says "none yet, add one"), then a "start here" guide, then shelves:
 * tools, short guides, new. A topic tile or the search box turns it into a plain list of results.
 * All in the browser over the items the page already has. With only a few items it says the library is
 * just starting and shows a dashed invite card; with none, an empty state that invites the first one.
 */
export function ToolHome({ tools, now }: { tools: Tool[]; now: number }) {
  const t = useTranslations("toolbox");
  const [topic, setTopic] = useState<ToolTopic | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const tool of tools) for (const tp of tool.topics) c[tp] = (c[tp] ?? 0) + 1;
    return c;
  }, [tools]);

  const q = query.trim().toLowerCase();
  const filtering = topic !== null || q !== "";
  const results = useMemo(() => {
    if (!filtering) return [];
    return tools.filter((tool) => {
      if (topic && !tool.topics.includes(topic)) return false;
      if (!q) return true;
      const hay = [tool.title, tool.why, tool.added_by_name, tool.kind, ...tool.topics.map((tp) => t(`topics.${tp}`))].join(" ").toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [tools, topic, q, filtering, t]);

  const byVotes = (a: Tool, b: Tool) => b.vote_count - a.vote_count || Date.parse(b.created_at) - Date.parse(a.created_at);
  const guides = tools.filter((x) => x.kind === "lesson").sort(byVotes);
  const gear = tools.filter((x) => x.kind !== "lesson").sort(byVotes);
  const fresh = tools.filter((x) => isNewTool(x.created_at, now));
  const featured = guides[0] ?? null;
  const few = tools.length > 0 && tools.length < FEW;

  const Arrow = ArrowLeft;
  const shelf = (key: string, title: string, items: Tool[], invite = false) => {
    if (items.length === 0 && !invite) return null;
    const expanded = open[key] === true;
    const shown = expanded ? items : items.slice(0, SHELF);
    return (
      <section aria-labelledby={`shelf-${key}`} className="grid gap-4" data-testid={`shelf-${key}`}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={`shelf-${key}`} className="text-2xl font-bold text-fg">
            {title}
          </h2>
          <span className="text-sm text-fg-subtle">{t("count", { n: items.length })}</span>
        </div>
        <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {shown.map((tool) => (
            <li key={tool.id} className="grid w-[78%] shrink-0 snap-start sm:w-auto">
              <ToolCard tool={tool} now={now} />
            </li>
          ))}
          {invite && (
            <li className="grid w-[78%] shrink-0 snap-start sm:w-auto" data-testid="invite-card">
              <Link
                href="/toolbox/new"
                className="grid h-full place-items-center content-center gap-3 rounded-2xl border border-dashed border-border-accent p-6 text-center transition-colors hover:border-brand-purple hover:bg-brand-purple/10"
              >
                <span className="grid size-11 place-items-center rounded-xl bg-brand-purple text-white">
                  <Plus aria-hidden className="size-5" />
                </span>
                <span className="text-lg font-bold text-fg">{t("inviteTitle")}</span>
                <span className="text-sm text-fg-muted">{t("inviteBody")}</span>
              </Link>
            </li>
          )}
        </ul>
        {items.length > SHELF && (
          <button type="button" onClick={() => setOpen((o) => ({ ...o, [key]: !expanded }))} className="w-fit text-sm font-semibold text-brand-purple-soft underline-offset-4 hover:underline">
            {expanded ? t("showLess") : t("showAll", { n: items.length })}
          </button>
        )}
      </section>
    );
  };

  return (
    <div className="grid gap-8" data-testid="toolbox-home">
      <label className="relative block">
        <span className="sr-only">{t("searchLabel")}</span>
        <Search aria-hidden className="pointer-events-none absolute inset-y-0 start-3.5 my-auto size-[18px] text-fg-subtle" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchPlaceholder")}
          maxLength={80}
          className={cn(inputClass, "h-12 w-full ps-11 text-base")}
          data-testid="toolbox-search"
        />
      </label>

      <div role="group" aria-label={t("filterLabel")} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="topic-tiles">
        {TOOL_TOPICS.map((tp) => {
          const Icon = TOPIC_ICON[tp];
          const n = counts[tp] ?? 0;
          const body = (
            <>
              <span className="grid size-10 place-items-center rounded-lg border border-border-strong bg-bg-deep text-brand-purple-soft">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="grid gap-0.5">
                <span className="text-lg font-bold text-fg">{t(`topics.${tp}`)}</span>
                <span className="text-xs text-fg-subtle">{n > 0 ? t("count", { n }) : t("tileEmpty")}</span>
              </span>
            </>
          );
          const cls = cn(
            raisedPanelClass,
            "grid min-h-28 content-between gap-3 rounded-2xl p-4 text-start transition-colors duration-150 hover:border-brand-purple",
            n === 0 && "border-dashed opacity-80",
            topic === tp && "border-brand-purple bg-brand-purple/15",
          );
          // An empty topic invites a first item (the add form opens with this topic ticked).
          return n === 0 ? (
            <Link key={tp} href={{ pathname: "/toolbox/new", query: { topic: tp } }} className={cls} data-testid={`tile-${tp}`} data-empty="1">
              {body}
            </Link>
          ) : (
            <button key={tp} type="button" aria-pressed={topic === tp} onClick={() => setTopic(topic === tp ? null : tp)} className={cls} data-testid={`tile-${tp}`}>
              {body}
            </button>
          );
        })}
      </div>

      {filtering ? (
        <section aria-labelledby="results-h" className="grid gap-4" data-testid="toolbox-results">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="results-h" className="text-2xl font-bold text-fg">
              {topic ? t(`topics.${topic}`) : t("resultsTitle")}
            </h2>
            <button
              type="button"
              onClick={() => {
                setTopic(null);
                setQuery("");
              }}
              className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-brand-purple-soft underline-offset-4 hover:underline"
              data-testid="toolbox-back"
            >
              <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
              {t("backToTopics")}
            </button>
          </div>
          <p className="text-sm text-fg-subtle" role="status" data-testid="toolbox-count">
            {t("count", { n: results.length })}
          </p>
          {results.length === 0 ? (
            <p className="rounded-lg border border-border p-6 text-fg-muted">{t("noResults")}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="toolbox-list">
              {results.map((tool) => (
                <li key={tool.id} className="grid">
                  <ToolCard tool={tool} now={now} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : tools.length === 0 ? (
        <section className="grid justify-items-center gap-4 rounded-2xl border border-dashed border-border-accent p-10 text-center" data-testid="toolbox-empty">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-purple text-white">
            <Plus aria-hidden className="size-6" />
          </span>
          <h2 className="text-2xl font-bold text-fg">{t("emptyHeroTitle")}</h2>
          <p className="max-w-[46ch] text-fg-muted">{t("emptyHeroBody")}</p>
          <Link href="/toolbox/new" className="btn btn-primary h-12 gap-2 px-6 text-base">
            <Plus aria-hidden className="size-[18px]" />
            {t("add")}
          </Link>
        </section>
      ) : (
        <>
          {few && (
            <p className="flex items-start gap-2.5 rounded-xl border border-border-accent bg-brand-purple/10 px-4 py-3 text-fg-muted" data-testid="toolbox-few">
              <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-purple-soft" />
              {t("fewBanner", { n: tools.length })}
            </p>
          )}
          {featured && (
            <section
              aria-labelledby="featured-h"
              className="grid gap-4 rounded-3xl border border-brand-purple bg-gradient-to-br from-brand-purple/35 to-bg-raised p-6 shadow-[var(--glow-featured)] sm:p-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-center"
              data-testid="toolbox-featured"
            >
              <div className="grid gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-border-accent px-2 py-0.5 text-xs font-medium text-brand-purple-soft">{t("startHere")}</span>
                  <KindChip kind={featured.kind} />
                  {isNewTool(featured.created_at, now) && <NewTag label={t("newTag")} />}
                </div>
                <h2 id="featured-h" className="text-[clamp(1.75rem,4vw,2.5rem)] leading-tight font-extrabold text-fg" dir="auto">
                  {featured.title}
                </h2>
                <p className="max-w-[60ch] text-fg-muted" dir="auto">
                  {featured.why}
                </p>
              </div>
              <div className="grid gap-3">
                <Link href={`/toolbox/${featured.slug}`} className="btn btn-primary h-14 gap-2 px-6 text-base" data-testid="featured-cta">
                  <Arrow aria-hidden className="size-[18px] ltr:rotate-180" />
                  {t("guideCta", { n: readMinutes(featured.example, featured.install_text, featured.why) })}
                </Link>
                <p className="flex items-center justify-between gap-3 text-sm text-fg-subtle">
                  <span>{t("usefulAria", { n: featured.vote_count })}</span>
                  <span dir="auto">{t("addedBy", { name: featured.added_by_name })}</span>
                </p>
              </div>
            </section>
          )}
          {shelf("tools", t("shelfTools"), gear, few)}
          {shelf("guides", t("shelfGuides"), featured ? guides.slice(1) : guides)}
          {/* With only a few items the "new" shelf would just repeat them. */}
          {shelf("new", t("shelfNew"), few ? [] : fresh)}
        </>
      )}
    </div>
  );
}
