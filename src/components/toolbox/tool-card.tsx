"use client";

import { ArrowUp, Bot, BookOpen, Puzzle, Sparkles, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { raisedPanelClass } from "@/components/admin/styles";
import { ToolExample } from "@/components/toolbox/tool-example";
import { isNewTool, type Tool, type ToolKind } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

export const KIND_ICON: Record<ToolKind, typeof Sparkles> = { skill: Sparkles, agent: Bot, plugin: Puzzle, lesson: BookOpen };

/** The kind of an item with its small icon (never colour alone). */
export function KindChip({ kind }: { kind: ToolKind }) {
  const t = useTranslations("toolbox");
  const Icon = KIND_ICON[kind];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-border-accent px-2 py-0.5 text-xs font-medium text-brand-purple-soft">
      <Icon aria-hidden className="size-3.5" />
      {t(`kinds.${kind}`)}
    </span>
  );
}

export function NewTag({ label }: { label: string }) {
  return <span className="rounded-md bg-brand-purple px-2 py-0.5 text-xs font-bold text-white shadow-[0_0_12px_rgba(138,43,255,.55)]">{label}</span>;
}

/** The small "stars" mark, with the number in words for screen readers. */
export function Stars({ n }: { n: number }) {
  const t = useTranslations("toolbox");
  return (
    <span className="inline-flex items-center gap-1 text-sm text-fg-muted" title={t("stars", { n })}>
      <Star aria-hidden className="size-3.5 text-brand-purple-soft" />
      <bdi className="font-mono text-[0.8125rem] text-fg">{n.toLocaleString("en")}</bdi>
      <span className="sr-only">{t("stars", { n })}</span>
    </span>
  );
}

/**
 * A card of the list (look A "הספרייה"): the example on top, the kind and level, the name, why it is
 * useful, then votes, stars and who added it. The whole card opens the item (the name is the link,
 * stretched over the card), so there is one tab stop per card.
 */
export function ToolCard({ tool, now }: { tool: Tool; now: number }) {
  const t = useTranslations("toolbox");
  const fresh = isNewTool(tool.created_at, now);
  return (
    <article
      className={cn(raisedPanelClass, "group relative grid content-start gap-3 rounded-2xl p-3.5 transition-colors duration-150 focus-within:border-brand-purple hover:border-brand-purple")}
      data-testid="tool-card"
      data-slug={tool.slug}
    >
      {tool.example ? (
        <ToolExample text={tool.example} />
      ) : tool.install_text ? (
        <ToolExample text={tool.install_text} />
      ) : (
        <div aria-hidden className="grid h-16 place-items-center rounded-xl border border-border bg-bg-deep text-brand-purple-soft">
          {(() => {
            const Icon = KIND_ICON[tool.kind];
            return <Icon className="size-6" />;
          })()}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <KindChip kind={tool.kind} />
        {fresh && <NewTag label={t("newTag")} />}
        <span className="ms-auto text-xs text-fg-subtle">{t(`levels.${tool.level}`)}</span>
      </div>
      <h2 className="text-[1.125rem] leading-snug font-bold text-fg" dir="auto">
        <Link href={`/toolbox/${tool.slug}`} className="rounded-sm outline-offset-4 after:absolute after:inset-0 after:content-['']">
          {tool.title}
        </Link>
      </h2>
      <p className="line-clamp-3 text-[0.9375rem] leading-relaxed text-fg-muted" dir="auto">
        {tool.why}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-sm text-fg-muted">
        <span className="inline-flex items-center gap-1.5" title={t("usefulAria", { n: tool.vote_count })}>
          <ArrowUp aria-hidden className="size-4 text-brand-purple-soft" />
          <bdi className="font-mono text-fg">{tool.vote_count}</bdi>
          <span>{t("useful")}</span>
        </span>
        {tool.gh_stars !== null && <Stars n={tool.gh_stars} />}
        <span className="ms-auto min-w-0 truncate text-xs text-fg-subtle" dir="auto">
          {t("addedBy", { name: tool.added_by_name })}
        </span>
      </div>
    </article>
  );
}
