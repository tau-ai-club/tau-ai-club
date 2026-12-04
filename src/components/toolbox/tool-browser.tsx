"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { ToolCard } from "@/components/toolbox/tool-card";
import { inputClass } from "@/components/admin/styles";
import { TOOL_TOPICS, type Tool, type ToolTopic } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

/**
 * The list with its topic chips (each with a count), the search box and the sort. All in the
 * browser over the items the page already has (a few hundred at most): no request per keystroke.
 * Every chip is a real button with `aria-pressed`, and the state is told in words (the count line).
 */
export function ToolBrowser({ tools, now }: { tools: Tool[]; now: number }) {
  const t = useTranslations("toolbox");
  const [topic, setTopic] = useState<ToolTopic | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "useful">("new");

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const tool of tools) for (const tp of tool.topics) c[tp] = (c[tp] ?? 0) + 1;
    return c;
  }, [tools]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tools.filter((tool) => {
      if (topic !== "all" && !tool.topics.includes(topic)) return false;
      if (!q) return true;
      const hay = [tool.title, tool.why, tool.added_by_name, tool.kind, ...tool.topics.map((tp) => t(`topics.${tp}`))].join(" ").toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
    // "Newest" is the order the page sends (newest first); "useful" is votes, then newest.
    return sort === "useful" ? [...list].sort((a, b) => b.vote_count - a.vote_count || Date.parse(b.created_at) - Date.parse(a.created_at)) : list;
  }, [tools, topic, query, sort, t]);

  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors duration-150",
      active ? "border-brand-purple bg-brand-purple text-white" : "border-border-strong text-fg-muted hover:border-border-accent hover:text-fg",
    );

  return (
    <div className="grid gap-5" data-testid="toolbox-browser">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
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
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          {t("sortLabel")}
          <select value={sort} onChange={(e) => setSort(e.target.value as "new" | "useful")} className={cn(inputClass, "h-12")} data-testid="toolbox-sort">
            <option value="new">{t("sortNew")}</option>
            <option value="useful">{t("sortUseful")}</option>
          </select>
        </label>
      </div>

      <div role="group" aria-label={t("filterLabel")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <button type="button" aria-pressed={topic === "all"} onClick={() => setTopic("all")} className={chip(topic === "all")} data-testid="toolbox-chip-all">
          {t("all")}
          <bdi className="font-mono text-xs opacity-80">{tools.length}</bdi>
        </button>
        {TOOL_TOPICS.filter((tp) => counts[tp]).map((tp) => (
          <button key={tp} type="button" aria-pressed={topic === tp} onClick={() => setTopic(tp)} className={chip(topic === tp)} data-testid={`toolbox-chip-${tp}`}>
            {t(`topics.${tp}`)}
            <bdi className="font-mono text-xs opacity-80">{counts[tp]}</bdi>
          </button>
        ))}
      </div>

      <p className="text-sm text-fg-subtle" role="status" data-testid="toolbox-count">
        {t("count", { n: shown.length })}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-lg border border-border p-6 text-fg-muted">{tools.length === 0 ? t("empty") : t("emptyFilter")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="toolbox-list">
          {shown.map((tool) => (
            <li key={tool.id} className="grid">
              <ToolCard tool={tool} now={now} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
