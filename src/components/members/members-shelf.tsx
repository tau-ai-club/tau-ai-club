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

type Tab = "go" | "mine";
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The members page, one view (DECISIONS 03.12, mock ② "המדף שלי"): the squares meter on top, then two
 * tabs. "To connect": new people from the last 14 days first, then the rest, each with a LinkedIn
 * button and "I connected". "My connections": a gallery of the people marked, each with a big
 * Profile button. Each person shows once; marking moves them between the tabs. People without a
 * LinkedIn link sit at the bottom of "To connect" with their profile only. The marks are this
 * viewer's own and stay in this browser (linkedin-marks: localStorage, keyed by member id); nothing
 * about who connected with whom is sent anywhere or stored on the server.
 */
export function MembersShelf({ viewerId, rows }: { viewerId: string; rows: ShelfRow[] }) {
  const t = useTranslations("directory");
  const locale = useLocale();
  const marks = useLinkedinMarks(viewerId);
  const [tab, setTab] = useState<Tab>("go");
  const [note, setNote] = useState<{ text: string } | null>(null);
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
  const fresh = todo.filter((r) => r.fresh);
  const older = todo.filter((r) => !r.fresh);
  const mine = doneIds
    .slice()
    .reverse()
    .map((id) => byId.get(id)!);
  const n = doneIds.length;
  const total = withLink.length;
  const full = total > 0 && n >= total;

  // The list fades in on every tab change (not for reduced motion).
  useEffect(() => {
    if (!body.current || reduced()) return;
    const a = animate(body.current, { opacity: [0, 1], y: [8, 0] }, { duration: 0.4, ease: [0.22, 1, 0.36, 1] });
    return () => a.stop();
  }, [tab]);
  // A card that just moved lands with a short slide.
  useEffect(() => {
    if (!moved || reduced()) return;
    const el = document.querySelector(`[data-shelf-id="${CSS.escape(moved)}"]`);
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
    setNote({ text: t(marking ? "shelfMarked" : "shelfUnmarked", { name: r.full_name }) });
  };

  const who = (r: ShelfRow) => (
    <Link href={`/members/${r.id}`} className="inline-flex items-center gap-1 font-bold text-fg hover:underline hover:decoration-brand-purple-soft hover:underline-offset-4" data-testid="shelf-name">
      <bdi>{r.full_name}</bdi>
      <Caret aria-hidden className="size-3 shrink-0 text-brand-purple-soft" weight="bold" />
    </Link>
  );

  const row = (r: ShelfRow) => {
    const boxId = `shelf-done-${r.id}`;
    return (
      <li
        key={r.id}
        data-shelf-id={r.id}
        data-testid="linkedin-row"
        data-copy="data"
        data-new={r.fresh ? "true" : "false"}
        data-done="false"
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-bg-raised p-3.5 sm:flex-nowrap sm:p-4",
          r.fresh ? "border-brand-purple shadow-[var(--glow-featured)]" : "border-brand-purple/40",
        )}
      >
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-3.5">
          <MemberAvatar name={r.full_name} src={r.photo} size={44} />
          <div className="grid min-w-0 gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {who(r)}
              {r.fresh && <span className="rounded-md border border-brand-purple bg-brand-purple/20 px-1.5 text-xs font-semibold text-fg">{t("linkedinNewTag")}</span>}
            </span>
            {(r.subline || r.when) && (
              <span className="text-sm break-words text-fg-subtle">
                {r.subline}
                {r.subline && r.when && " · "}
                {r.when && (
                  <span className="text-brand-purple-soft" data-testid="linkedin-when">
                    {r.when}
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 items-center gap-2 sm:ms-auto sm:w-auto">
          <a
            href={r.linkedin!}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="btn btn-primary h-11 flex-1 px-4 text-sm sm:h-10 sm:flex-none"
            data-testid="linkedin-open"
          >
            <LinkedinLogo aria-hidden weight="fill" />
            {t("linkedinOpen")}
            <ArrowUpRight aria-hidden weight="bold" className="rtl:-scale-x-100" />
            <span className="sr-only">{t("linkedinOpenSr", { name: r.full_name })}</span>
          </a>
          <label
            htmlFor={boxId}
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm whitespace-nowrap text-fg-muted hover:border-border-strong hover:text-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-purple sm:min-h-10 sm:flex-none"
          >
            <input id={boxId} type="checkbox" className="peer sr-only" checked={false} onChange={() => toggle(r)} data-testid="linkedin-done" />
            <span aria-hidden className="size-4 rounded border border-border-strong" />
            {t("linkedinMark")}
            <span className="sr-only">: {r.full_name}</span>
          </label>
        </div>
      </li>
    );
  };

  const heading = (text: string, count: number, soft = false) => (
    <h3 className={cn("mt-7 mb-3 flex items-center gap-3 text-sm font-bold", soft ? "text-fg-subtle" : "text-fg-muted")}>
      {text}
      <bdi className="font-mono text-brand-purple-soft">{count}</bdi>
      <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-border to-transparent rtl:bg-gradient-to-l" />
    </h3>
  );
  const none = (text: string) => (
    <p className="mt-7 flex items-center gap-2.5 text-sm text-fg-subtle">
      <CheckCircle aria-hidden weight="duotone" className="size-5 shrink-0 text-brand-purple-soft" />
      {text}
    </p>
  );

  const tabBtn = (key: Tab, label: string, count: number) => {
    const on = tab === key;
    return (
      <button
        type="button"
        role="tab"
        id={`shelf-tab-${key}`}
        aria-selected={on}
        aria-controls="shelf-panel"
        data-testid={`shelf-tab-${key}`}
        onClick={() => setTab(key)}
        className={cn(
          "flex min-h-12 items-center justify-center gap-2.5 rounded-xl text-[0.95rem] font-bold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple",
          on ? "bg-brand-purple/25 text-fg shadow-[inset_0_0_0_1px_var(--brand-purple),0_0_22px_color-mix(in_srgb,var(--brand-purple)_30%,transparent)]" : "text-fg-muted hover:text-fg",
        )}
      >
        {label}
        <bdi className="rounded-full bg-fg/10 px-2 font-mono text-[0.8rem] font-medium" data-testid={`shelf-count-${key}`}>
          {count}
        </bdi>
      </button>
    );
  };

  return (
    <div className="grid gap-0" data-testid="members-shelf">
      <section
        aria-label={t("meterLabel", { n, total })}
        className="rounded-2xl border border-border-accent bg-gradient-to-br from-brand-purple/25 to-bg-raised p-3.5 shadow-[0_0_40px_color-mix(in_srgb,var(--brand-purple)_16%,transparent),var(--highlight-top)] sm:p-4"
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
        {tabBtn("go", t("tabGo"), todo.length)}
        {tabBtn("mine", t("tabMine"), n)}
      </div>

      <p role="status" aria-live="polite" className={cn("mt-3 min-h-5 text-sm text-brand-purple-soft", !note && "opacity-0")} data-testid="shelf-note">
        {note?.text}
      </p>

      <div ref={body} role="tabpanel" id="shelf-panel" aria-labelledby={`shelf-tab-${tab}`} data-testid={`shelf-panel-${tab}`}>
        {tab === "go" ? (
          <>
            {fresh.length > 0 ? (
              <section data-testid="linkedin-new">
                {heading(t("sectionNew"), fresh.length)}
                <ul className="grid gap-2.5" data-testid="linkedin-list">
                  {fresh.map(row)}
                </ul>
              </section>
            ) : (
              <div data-testid="linkedin-none-new">{none(t("linkedinNoneNew"))}</div>
            )}
            {older.length > 0 ? (
              <section data-testid="linkedin-old">
                {heading(t("sectionTodo"), older.length)}
                <ul className="grid gap-2.5" data-testid="linkedin-list">
                  {older.map(row)}
                </ul>
              </section>
            ) : (
              <div data-testid="linkedin-none-left">{none(t("noneLeft"))}</div>
            )}
            {noLink.length > 0 && (
              <section data-testid="shelf-nolink">
                {heading(t("sectionNoLink"), noLink.length, true)}
                <ul className="grid gap-2 sm:grid-cols-2">
                  {noLink.map((r) => (
                    <li key={r.id} data-testid="shelf-nolink-row" data-copy="data" className="flex items-center gap-3 rounded-xl border border-border bg-bg-raised/60 p-3 opacity-80">
                      <MemberAvatar name={r.full_name} src={r.photo} size={38} />
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        {who(r)}
                        {r.subline && <span className="text-sm break-words text-fg-subtle">{r.subline}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="mt-5 flex items-start gap-2.5 rounded-xl border border-dashed border-border-accent p-3 text-sm text-fg-muted">
              <UserCircle aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-brand-purple-soft" />
              <span>{t("shelfCallout")}</span>
            </p>
          </>
        ) : mine.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-border-accent p-5 text-center text-fg-muted" data-testid="shelf-mine-empty">
            {t("mineEmpty")}
          </p>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3" data-testid="shelf-gallery">
            {mine.map((r) => (
              <li
                key={r.id}
                data-shelf-id={r.id}
                data-testid="shelf-card"
                data-copy="data"
                className="grid content-start justify-items-center gap-2.5 rounded-xl border border-border-accent bg-gradient-to-b from-brand-purple/[0.14] to-bg-raised px-3 pt-4 pb-3.5 text-center shadow-[var(--highlight-top)]"
              >
                <span className="relative">
                  <MemberAvatar name={r.full_name} src={r.photo} size={68} />
                  <CheckCircle aria-hidden weight="fill" className="absolute -end-1 -bottom-1 size-6 rounded-full bg-bg text-brand-purple" />
                </span>
                <div className="grid gap-0.5">
                  {who(r)}
                  {r.subline && <span className="text-sm text-fg-subtle">{r.subline}</span>}
                </div>
                {r.bio && <p className="line-clamp-2 min-h-[2.6em] text-[0.8rem] leading-snug text-fg-subtle">{r.bio}</p>}
                <div className="flex w-full flex-wrap items-center gap-1.5">
                  <Link href={`/members/${r.id}`} className="btn btn-primary h-11 w-full px-3 text-sm sm:w-auto sm:flex-1" data-testid="shelf-profile">
                    <UserCircle aria-hidden weight="duotone" />
                    {t("profile")}
                    <span className="sr-only">: {r.full_name}</span>
                  </Link>
                  <a
                    href={r.linkedin!}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="btn btn-ghost h-11 flex-1 px-0 sm:size-11 sm:flex-none sm:shrink-0"
                    data-testid="shelf-linkedin"
                    aria-label={t("linkedinOpenSr", { name: r.full_name })}
                  >
                    <LinkedinLogo aria-hidden weight="fill" />
                  </a>
                  <button type="button" className="btn btn-ghost h-11 flex-1 px-0 sm:size-11 sm:flex-none sm:shrink-0" onClick={() => toggle(r)} data-testid="shelf-unmark" aria-label={t("unmarkSr", { name: r.full_name })}>
                    <ArrowCounterClockwise aria-hidden weight="bold" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-6 text-xs text-fg-subtle">{t("linkedinLocalNote")}</p>
    </div>
  );
}
