"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { animate } from "motion";
import { ArrowCounterClockwise, ArrowUpRight, CaretLeft, CaretRight, CheckCircle, LinkedinLogo, UserCircle } from "@phosphor-icons/react";
import { Link } from "@/i18n/navigation";
import { MemberAvatar } from "@/components/members/member-avatar";
import { useLinkedinMarks } from "@/components/members/linkedin-marks";
import { SquaresMeter } from "@/components/members/squares-meter";
import { cn } from "@/lib/utils";

export type ShelfRow = {
  id: string;
  full_name: string;
  subline: string;
  photo: string | null;
  /** null: no LinkedIn link on the profile (the person can't be marked). */
  linkedin: string | null;
  /** Added (or changed to a new address) in the last 14 days (DECISIONS 03.12). */
  fresh: boolean;
  /** "added yesterday", for a new row; null otherwise. */
  when: string | null;
  bio: string | null;
};

type Tab = "todo" | "done";
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The members tab (DECISIONS 13.12): the squares meter on top, then a two-way switch, "not connected" and
 * "connected", each a grid of square cards, 3 per row from a tablet up and 2 on a phone. "Not connected": the
 * people with a LinkedIn link this viewer hasn't marked, new people first (tag and glow), each with a LinkedIn
 * button and "I connected"; the people without a LinkedIn link come LAST, profile only. "Connected": the people
 * marked, each with Profile, LinkedIn and undo. Marking moves a card between the two. The marks are this
 * viewer's own and stay in this browser (linkedin-marks: localStorage, keyed by member id); nothing about who
 * connected with whom is sent anywhere or stored on the server.
 */
export function MembersGrid({ viewerId, rows }: { viewerId: string; rows: ShelfRow[] }) {
  const t = useTranslations("directory");
  const locale = useLocale();
  const marks = useLinkedinMarks(viewerId);
  const [tab, setTab] = useState<Tab>("todo");
  const [note, setNote] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const Caret = locale === "he" ? CaretLeft : CaretRight;

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const withLink = useMemo(() => rows.filter((r) => r.linkedin), [rows]);
  const noLink = useMemo(() => rows.filter((r) => !r.linkedin), [rows]);
  // Only people who still exist and still have a link count (an old mark of someone who left is ignored).
  const doneIds = useMemo(() => marks.done.filter((id) => byId.get(id)?.linkedin), [marks.done, byId]);
  const isDone = (id: string) => doneIds.includes(id);
  const todo = withLink.filter((r) => !isDone(r.id));
  const mine = doneIds
    .slice()
    .reverse()
    .map((id) => byId.get(id)!);
  const n = doneIds.length;
  const total = withLink.length;
  const full = total > 0 && n >= total;

  // The list fades in on every switch (not for reduced motion).
  useEffect(() => {
    if (!body.current || reduced()) return;
    const a = animate(body.current, { opacity: [0, 1], y: [8, 0] }, { duration: 0.4, ease: [0.22, 1, 0.36, 1] });
    return () => a.stop();
  }, [tab]);
  // A card that just moved lands with a short slide.
  useEffect(() => {
    if (!moved || reduced()) return;
    const el = document.querySelector(`[data-grid-id="${CSS.escape(moved)}"]`);
    if (!el) return;
    const a = animate(el, { opacity: [0, 1], y: [-14, 0] }, { duration: 0.5, ease: [0.2, 0.8, 0.2, 1] });
    return () => a.stop();
  }, [moved, tab]);
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 3200);
    return () => window.clearTimeout(id);
  }, [note]);

  const toggle = (r: ShelfRow) => {
    const marking = !isDone(r.id);
    marks.toggleDone(r.id);
    setMoved(r.id);
    setNote(t(marking ? "gridMarked" : "gridUnmarked", { name: r.full_name }));
  };

  const identity = (r: ShelfRow, done: boolean) => (
    <>
      <span className="relative shrink-0">
        <MemberAvatar name={r.full_name} src={r.photo} size={64} />
        {done && <CheckCircle aria-hidden weight="fill" className="absolute -end-1 -bottom-1 size-6 rounded-full bg-bg text-brand-purple" />}
      </span>
      <div className="grid min-w-0 justify-items-center gap-0.5">
        <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <Link href={`/members/${r.id}`} className="inline-flex items-center gap-1 font-bold text-fg hover:underline hover:decoration-brand-purple-soft hover:underline-offset-4" data-testid="shelf-name">
            <bdi>{r.full_name}</bdi>
            <Caret aria-hidden className="size-3 shrink-0 text-brand-purple-soft" weight="bold" />
          </Link>
          {r.fresh && !done && <span className="rounded-md border border-brand-purple bg-brand-purple/20 px-1.5 text-xs font-semibold text-fg">{t("linkedinNewTag")}</span>}
        </span>
        {(r.subline || (r.when && !done)) && (
          <span className="text-sm break-words text-fg-subtle">
            {r.subline}
            {r.subline && r.when && !done && " · "}
            {r.when && !done && (
              <span className="text-brand-purple-soft" data-testid="linkedin-when">
                {r.when}
              </span>
            )}
          </span>
        )}
      </div>
    </>
  );

  const cardCls = (r: ShelfRow, done: boolean) =>
    cn(
      "flex aspect-square h-full flex-col items-center justify-center gap-2 rounded-xl border bg-bg-raised p-2.5 text-center sm:gap-2.5 sm:p-3",
      done ? "border-border-accent bg-gradient-to-b from-brand-purple/[0.14] to-bg-raised" : r.fresh ? "border-brand-purple shadow-[var(--glow-featured)]" : "border-brand-purple/40",
    );

  const todoCard = (r: ShelfRow) => (
    <li key={r.id} data-grid-id={r.id} data-testid="linkedin-row" data-copy="data" data-new={r.fresh ? "true" : "false"} className={cardCls(r, false)}>
      {identity(r, false)}
      <div className="flex w-full items-center justify-center gap-2">
        <a href={r.linkedin!} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-primary h-10 px-3 text-sm max-sm:size-10 max-sm:px-0" data-testid="linkedin-open">
          <LinkedinLogo aria-hidden weight="fill" />
          <span className="max-sm:sr-only">{t("linkedinOpen")}</span>
          <ArrowUpRight aria-hidden weight="bold" className="max-sm:hidden rtl:-scale-x-100" />
          <span className="sr-only">{t("linkedinOpenSr", { name: r.full_name })}</span>
        </a>
        <label
          htmlFor={`grid-done-${r.id}`}
          className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm whitespace-nowrap text-fg-muted hover:border-border-strong hover:text-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-purple max-sm:size-10 max-sm:px-0"
        >
          <input id={`grid-done-${r.id}`} type="checkbox" className="peer sr-only" checked={false} onChange={() => toggle(r)} data-testid="linkedin-done" />
          <span aria-hidden className="size-4 rounded border border-border-strong" />
          <span className="max-sm:sr-only">{t("linkedinMark")}</span>
          <span className="sr-only">: {r.full_name}</span>
        </label>
      </div>
    </li>
  );

  const doneCard = (r: ShelfRow) => (
    <li key={r.id} data-grid-id={r.id} data-testid="shelf-card" data-copy="data" className={cardCls(r, true)}>
      {identity(r, true)}
      <div className="flex w-full items-center justify-center gap-2">
        <Link href={`/members/${r.id}`} className="btn btn-primary h-10 px-3 text-sm max-sm:size-10 max-sm:px-0" data-testid="shelf-profile">
          <UserCircle aria-hidden weight="duotone" />
          <span className="max-sm:sr-only">{t("profile")}</span>
          <span className="sr-only">: {r.full_name}</span>
        </Link>
        <a
          href={r.linkedin!}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="btn btn-ghost size-10 shrink-0 px-0"
          data-testid="shelf-linkedin"
          aria-label={t("linkedinOpenSr", { name: r.full_name })}
        >
          <LinkedinLogo aria-hidden weight="fill" />
        </a>
        <button type="button" className="btn btn-ghost size-10 shrink-0 px-0" onClick={() => toggle(r)} data-testid="shelf-unmark" aria-label={t("unmarkSr", { name: r.full_name })}>
          <ArrowCounterClockwise aria-hidden weight="bold" />
        </button>
      </div>
    </li>
  );

  const noLinkCard = (r: ShelfRow) => (
    <li key={r.id} data-testid="shelf-nolink-row" data-copy="data" className={cn(cardCls(r, false), "border-border opacity-80")}>
      {identity(r, false)}
    </li>
  );

  const gridCls = "grid grid-cols-2 gap-3 sm:grid-cols-3";
  const heading = (text: string, count: number, soft = false) => (
    <h3 className={cn("mt-8 mb-3 flex items-center gap-3 text-sm font-bold first:mt-0", soft ? "text-fg-subtle" : "text-fg-muted")}>
      {text}
      <bdi className="font-mono text-brand-purple-soft">{count}</bdi>
      <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-border to-transparent rtl:bg-gradient-to-l" />
    </h3>
  );

  const tabBtn = (key: Tab, label: string, count: number) => {
    const on = tab === key;
    return (
      <button
        type="button"
        role="tab"
        id={`grid-tab-${key}`}
        aria-selected={on}
        aria-controls="grid-panel"
        data-testid={`grid-tab-${key}`}
        onClick={() => setTab(key)}
        className={cn(
          "flex min-h-12 items-center justify-center gap-2.5 rounded-xl text-[0.95rem] font-bold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple",
          on ? "bg-brand-purple/25 text-fg shadow-[inset_0_0_0_1px_var(--brand-purple),0_0_22px_color-mix(in_srgb,var(--brand-purple)_30%,transparent)]" : "text-fg-muted hover:text-fg",
        )}
      >
        {label}
        <bdi className="rounded-full bg-fg/10 px-2 font-mono text-[0.8rem] font-medium" data-testid={`grid-count-${key}`}>
          {count}
        </bdi>
      </button>
    );
  };

  return (
    <div className="grid gap-0" data-testid="members-grid">
      <section
        aria-label={t("meterLabel", { n, total })}
        className="rounded-2xl border border-border-accent bg-gradient-to-br from-brand-purple/25 to-bg-raised p-3.5 shadow-[0_0_40px_color-mix(in_srgb,var(--brand-purple)_16%,transparent),var(--highlight-top)]"
      >
        <SquaresMeter n={n} total={total} ready={marks.ready} height={64} label={t("meterLabel", { n, total })}>
          <span className="text-sm text-fg-subtle">{full ? t("meterFull") : t("meterCaption")}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-fg/10" aria-hidden>
            <i
              className="block h-full rounded-full bg-gradient-to-r from-brand-purple-deeper via-brand-purple to-brand-purple-soft shadow-[0_0_12px_var(--brand-purple)] transition-[width] duration-700 motion-reduce:transition-none"
              style={{ width: total ? `${Math.round((n / total) * 100)}%` : "0%" }}
            />
          </span>
        </SquaresMeter>
      </section>

      <div role="tablist" aria-label={t("tabsLabel")} className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-bg-deep/60 p-1.5">
        {tabBtn("todo", t("gridNotConnected"), todo.length)}
        {tabBtn("done", t("gridConnected"), n)}
      </div>

      <p role="status" aria-live="polite" className={cn("mt-3 min-h-5 text-sm text-brand-purple-soft", !note && "opacity-0")} data-testid="shelf-note">
        {note}
      </p>

      <div ref={body} role="tabpanel" id="grid-panel" aria-labelledby={`grid-tab-${tab}`} data-testid={`grid-panel-${tab}`} className="mt-2">
        {tab === "todo" ? (
          <section data-testid="grid-not-connected">
            {heading(t("gridNotConnected"), todo.length)}
            {todo.length === 0 ? <p className="text-sm text-fg-subtle">{t("noneLeft")}</p> : <ul className={gridCls}>{todo.map(todoCard)}</ul>}
            {noLink.length > 0 && (
              <div data-testid="shelf-nolink">
                {heading(t("sectionNoLink"), noLink.length, true)}
                <ul className={gridCls}>{noLink.map(noLinkCard)}</ul>
              </div>
            )}
          </section>
        ) : (
          <section data-testid="grid-connected">
            {heading(t("gridConnected"), mine.length)}
            {mine.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-accent p-5 text-center text-fg-muted" data-testid="shelf-mine-empty">
                {t("mineEmpty")}
              </p>
            ) : (
              <ul className={gridCls}>{mine.map(doneCard)}</ul>
            )}
          </section>
        )}
      </div>
      <p className="mt-6 text-xs text-fg-subtle">{t("linkedinLocalNote")}</p>
    </div>
  );
}
