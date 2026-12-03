"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Check } from "lucide-react";
import { MemberAvatar } from "@/components/members/member-avatar";
import { useLinkedinMarks } from "@/components/members/linkedin-marks";
import { cn } from "@/lib/utils";

export type LinkedinRow = {
  id: string;
  full_name: string;
  subline: string;
  photo: string | null;
  linkedin: string;
  /** Added (or changed to a new address) in the last 30 days (DECISIONS 03.12). */
  fresh: boolean;
  /** "added yesterday", for a new row; null otherwise. */
  when: string | null;
};

type SquareState = "new" | "done" | "todo";

/**
 * The "Connect on LinkedIn" list (25.11). LinkedIn has no allowed way to send requests for you,
 * so this makes doing it by hand quick: open a profile in a new tab, connect there, mark it done.
 * Since 03.12 (layout C): a map with one square per member on top (new, marked, not yet; a tap
 * jumps to that person), then the last 30 days first, a dashed "up to here" line, then everyone
 * older. The marks are this viewer's own and stay in this browser (linkedin-marks: localStorage,
 * keyed by member id, e.g. `tau-linkedin-done:${viewerId}`): nothing about who connected with whom
 * is sent anywhere or stored on the server.
 */
export function LinkedinList({ viewerId, rows }: { viewerId: string; rows: LinkedinRow[] }) {
  const t = useTranslations("directory");
  const marks = useLinkedinMarks(viewerId);
  const fresh = useMemo(() => rows.filter((r) => r.fresh), [rows]);
  const old = useMemo(() => rows.filter((r) => !r.fresh), [rows]);
  const isDone = (id: string) => marks.done.includes(id);
  const stateOf = (r: LinkedinRow): SquareState => (isDone(r.id) ? "done" : r.fresh ? "new" : "todo");
  // The map's order: new first, then marked, then not yet (the legend reads the same way).
  const RANK: Record<SquareState, number> = { new: 0, done: 1, todo: 2 };
  const squares = rows.map((r) => ({ r, s: stateOf(r) })).sort((a, b) => RANK[a.s] - RANK[b.s]);
  const count = (s: SquareState) => squares.filter((x) => x.s === s).length;
  const label: Record<SquareState, string> = { new: t("linkedinMapNew"), done: t("linkedinMapDone"), todo: t("linkedinMapTodo") };

  const row = (m: LinkedinRow) => {
    const done = isDone(m.id);
    const boxId = `li-done-${m.id}`;
    return (
      <li
        key={m.id}
        id={`li-${m.id}`}
        data-testid="linkedin-row"
        data-done={done ? "true" : "false"}
        data-new={m.fresh ? "true" : "false"}
        className={cn(
          "flex scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border bg-bg-raised p-3.5 transition-opacity duration-200 sm:flex-nowrap sm:p-4",
          done ? "border-border opacity-55" : m.fresh ? "border-brand-purple shadow-[var(--glow-featured)]" : "border-brand-purple/40",
        )}
      >
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3.5">
          <MemberAvatar name={m.full_name} src={m.photo} size={44} />
          <div className="grid min-w-0 gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={cn("font-semibold break-words text-fg", done && "line-through decoration-fg-subtle")}>
                <bdi>{m.full_name}</bdi>
              </span>
              {m.fresh && <span className="rounded-md border border-border-accent px-1.5 text-xs text-brand-purple-soft">{t("linkedinNewTag")}</span>}
            </span>
            {(m.subline || m.when) && (
              <span className="text-sm break-words text-fg-subtle">
                {m.subline}
                {m.subline && m.when && " · "}
                {m.when && (
                  <span className="text-brand-purple-soft" data-testid="linkedin-when">
                    {m.when}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-2">
          <a
            href={m.linkedin}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={cn("btn h-10 px-4 text-sm", done ? "btn-ghost" : "btn-primary")}
            data-testid="linkedin-open"
          >
            {t("linkedinOpen")}
            <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
            <span className="sr-only">{t("linkedinOpenSr", { name: m.full_name })}</span>
          </a>
          <label
            htmlFor={boxId}
            className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm text-fg-muted has-[:checked]:border-brand-purple/60 has-[:checked]:text-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-purple"
          >
            <input id={boxId} type="checkbox" className="peer sr-only" checked={done} onChange={() => marks.toggleDone(m.id)} data-testid="linkedin-done" />
            <span aria-hidden className="flex size-4 items-center justify-center rounded border border-border-strong peer-checked:border-brand-purple peer-checked:bg-brand-purple">
              {done && <Check className="size-3 text-fg" />}
            </span>
            {done ? t("linkedinDone") : t("linkedinMark")}
            <span className="sr-only">: {m.full_name}</span>
          </label>
        </div>
      </li>
    );
  };

  const swatch = (s: SquareState, size: string) =>
    cn(
      size,
      "rounded-[0.3rem]",
      s === "new" && "bg-brand-purple shadow-[0_0_12px_var(--brand-purple)]",
      s === "done" && "bg-brand-purple/70",
      s === "todo" && "border border-border-strong",
    );

  return (
    <div className="grid gap-5">
      {/* The map: one square per member; a square is a jump link to that person's row. */}
      <section aria-labelledby="linkedin-map-heading" className="grid gap-3 rounded-xl border border-border-strong bg-bg-raised p-4 sm:p-5" data-testid="linkedin-map">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 id="linkedin-map-heading" className="font-bold text-fg">
            {t("linkedinMapTitle", { n: rows.length })}
          </h3>
          <p className="text-sm text-fg-muted">{t("linkedinMapHint")}</p>
        </div>
        <ul className="flex flex-wrap gap-1.5">
          {squares.map(({ r, s }) => (
            <li key={r.id}>
              <a
                href={`#li-${r.id}`}
                className={cn("block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple", swatch(s, "size-7 sm:size-8"))}
                data-testid="linkedin-square"
                data-state={s}
                title={r.full_name}
              >
                <span className="sr-only">
                  {r.full_name}: {label[s]}
                </span>
              </a>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-fg-muted" aria-live="polite" data-testid="linkedin-legend">
          {(["new", "done", "todo"] as const).map((s) => (
            <li key={s} className="inline-flex items-center gap-2" data-state={s}>
              <span aria-hidden className={swatch(s, "size-3")} />
              {label[s]} · <bdi className="font-mono">{count(s)}</bdi>
            </li>
          ))}
        </ul>
      </section>

      {fresh.length > 0 ? (
        <section aria-labelledby="linkedin-new-heading" className="grid gap-3" data-testid="linkedin-new">
          <h3 id="linkedin-new-heading" className="flex items-center gap-3 text-sm font-semibold text-fg-muted">
            {t("linkedinNewTitle")}
            <span aria-hidden className="h-px flex-1 bg-border" />
          </h3>
          <ul className="grid gap-2.5" data-testid="linkedin-list">
            {fresh.map(row)}
          </ul>
        </section>
      ) : (
        <p className="flex items-center gap-2.5 text-sm text-fg-muted" data-testid="linkedin-none-new">
          <Check aria-hidden className="size-4 shrink-0 text-brand-purple-soft" />
          {t("linkedinNoneNew")}
        </p>
      )}

      {old.length > 0 && (
        <section aria-label={t("linkedinOldTitle")} className="grid gap-3" data-testid="linkedin-old">
          {fresh.length > 0 && (
            <p className="flex items-center gap-3 text-sm font-semibold text-brand-purple-soft" data-testid="linkedin-cutoff">
              {t("linkedinCutoff")}
              <span aria-hidden className="h-0 flex-1 border-t-2 border-dashed border-brand-purple/60" />
            </p>
          )}
          <ul className="grid gap-2.5" data-testid="linkedin-list">
            {old.map(row)}
          </ul>
        </section>
      )}
      <p className="text-xs text-fg-subtle">{t("linkedinLocalNote")}</p>
    </div>
  );
}
