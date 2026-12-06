"use client";

import { useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PixelIcon } from "@/components/home/pixel-icon";
import { Link } from "@/i18n/navigation";

/**
 * One shelf of the shared-area hub (DECISIONS 06.12, F2 "מדפים"): a heading with the section's pixel
 * glyph and count, "all" link and two arrows, over a row of cards that scrolls sideways with snap.
 * The row scrolls inside itself, so the page never does. On a phone the next card peeks in. The row is a
 * focusable region (arrow keys scroll it) and cards that hold links bring themselves into view when
 * focused. The arrows move one screen toward the inline end / start in both directions of reading;
 * reduced motion jumps instead of gliding.
 */
export function Shelf({
  id,
  title,
  count,
  icon,
  allHref,
  children,
}: {
  id: string;
  title: string;
  count?: number | null;
  icon: React.ReactNode;
  allHref: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("shared");
  const rtl = useLocale() === "he";
  const row = useRef<HTMLUListElement>(null);
  const go = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // dir 1 = toward the end of reading (left in Hebrew); scrollLeft is negative in RTL, which scrollBy handles.
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * el.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
  };
  // The sheet's arrow points left (the end of reading in Hebrew); English flips it for "next", and "previous" is the mirror.
  const nextCls = "h-4 w-auto -scale-x-100 rtl:scale-x-100";
  const prevCls = "h-4 w-auto rtl:-scale-x-100";
  const btn =
    "inline-flex size-10 items-center justify-center rounded-md border border-border-accent text-fg transition-colors duration-150 hover:bg-surface-hover";
  return (
    <section aria-labelledby={`shelf-${id}`} className="min-w-0" data-testid={`shelf-${id}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id={`shelf-${id}`} className="flex items-center gap-3 text-2xl font-bold text-fg">
          <span className="inline-flex size-11 items-center justify-center rounded-md border border-border-accent bg-brand-purple/10">{icon}</span>
          {title}
          {typeof count === "number" && <span className="font-mono text-base font-medium text-brand-purple-soft">{count}</span>}
        </h2>
        <div className="flex items-center gap-2">
          <Link href={allHref} prefetch={false} className="me-1 inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-brand-purple-soft hover:underline" data-testid={`shelf-all-${id}`}>
            {t("all")}
            <PixelIcon glyph="arrow" className={nextCls} />
          </Link>
          <button type="button" onClick={() => go(-1)} className={btn} aria-label={t("shelfPrev", { name: title })}>
            <PixelIcon glyph="arrow" className={prevCls} />
          </button>
          <button type="button" onClick={() => go(1)} className={btn} aria-label={t("shelfNext", { name: title })}>
            <PixelIcon glyph="arrow" className={nextCls} />
          </button>
        </div>
      </div>
      <ul
        ref={row}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region must be focusable so the keyboard can scroll it
        tabIndex={0}
        aria-label={title}
        className="flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto pb-3 motion-safe:scroll-smooth focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-purple [&>li]:min-w-0 [&>li]:shrink-0 [&>li]:basis-[84%] [&>li]:snap-start sm:[&>li]:basis-[44%] lg:[&>li]:basis-[30%]"
        data-testid={`shelf-row-${id}`}
      >
        {children}
      </ul>
    </section>
  );
}
