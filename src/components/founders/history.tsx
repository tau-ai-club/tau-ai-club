"use client";

import { useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { whenLabel } from "./logic";
import type { BoardTask, HistoryRow, LinkLike } from "./types";

type T = ReturnType<typeof useTranslations<"foundersBoard">>;

/** What a history row says, in a word or a short phrase ("הועברה לבעבודה", "נוספו: מאיה"). */
export function historyWhat(row: Pick<HistoryRow, "kind" | "to" | "status_to" | "added" | "removed" | "member">, t: T): string {
  switch (row.kind) {
    case "created":
      return t("h_created");
    case "renamed":
      return row.to ? t("h_renamed", { to: row.to }) : t("h_renamedPlain");
    case "status":
      return row.status_to ? t("h_status", { to: t(`status_${row.status_to}`) }) : row.to ? t("h_status", { to: row.to }) : t("h_statusPlain");
    case "due":
      return row.to ? t("h_due", { to: row.to }) : t("h_dueCleared");
    case "owners": {
      const parts = [
        row.added?.length ? t("h_ownersAdded", { names: row.added.join(", ") }) : null,
        row.removed?.length ? t("h_ownersRemoved", { names: row.removed.join(", ") }) : null,
      ].filter(Boolean);
      return parts.length ? parts.join(" · ") : t("h_ownersPlain");
    }
    case "event":
      return row.to ? t("h_event", { to: row.to }) : t("h_eventCleared");
    case "deleted":
      return t("h_deleted");
    case "founder_added":
      return t("h_founderAdded", { name: row.member ?? "" });
    case "founder_removed":
      return t("h_founderRemoved", { name: row.member ?? "" });
  }
}

/** A card's footer line: what changed last, by whom, when. */
export function lastChangeLine(change: NonNullable<BoardTask["last_change"]>, t: T, locale: Locale): string {
  const what = change.kind === "status" && change.to ? t("h_status", { to: t(`status_${change.to}`) }) : historyWhat({ kind: change.kind }, t);
  return t("changeLine", { what, name: change.by_name, when: whenLabel(change.at, locale) });
}

/**
 * The board's "recent activity" feed: the latest changes across tasks, and founders joining or
 * leaving. A line names its task (a link, unless the task is gone).
 */
export function ActivityFeed({ rows, locale, basePath, LinkAs }: { rows: readonly HistoryRow[]; locale: Locale; basePath: string; LinkAs: LinkLike }) {
  const t = useTranslations("foundersBoard");
  if (!rows.length) return null;
  return (
    <section aria-labelledby="feed-h" className="grid gap-3 rounded-lg border border-border bg-bg-raised/55 p-4 sm:p-5" data-testid="activity-feed">
      <h2 id="feed-h" className="m-0 text-base text-fg">
        {t("feedTitle")}
      </h2>
      <ol className="m-0 grid list-none gap-2.5 p-0 text-[0.8125rem] text-fg-subtle">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {r.task_title ? (
                r.task_id && r.kind !== "deleted" ? (
                  <LinkAs href={`${basePath}/${r.task_id}`} className="font-semibold text-fg hover:text-brand-purple-soft">
                    {r.task_title}
                  </LinkAs>
                ) : (
                  <span className="font-semibold text-fg-muted">{r.task_title}</span>
                )
              ) : null}
              {r.task_title ? " · " : null}
              {historyWhat(r, t)} · {r.by_name}
            </span>
            <time dateTime={r.at} className="shrink-0">
              {whenLabel(r.at, locale)}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
