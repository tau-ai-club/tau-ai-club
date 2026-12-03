"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Images } from "@phosphor-icons/react";
import { PixelIcon } from "@/components/home/pixel-icon";

export type LessonTab = "lectures" | "workshops" | "photos";
const fromHash = (hash: string): LessonTab => {
  const h = hash.replace(/^#/, "");
  return h === "workshops" ? "workshops" : h === "photos" || h.startsWith("photos-") ? "photos" : "lectures";
};

/**
 * The page renders this (server side) just before the tabs: it marks <html data-lesson-tab> from
 * the URL hash before the tabs paint, so /learn#workshops (and the old /workshops redirect)
 * never shows Lectures first. The CSS below reads that mark; the tabs keep it in step.
 */
export const LESSON_TAB_SCRIPT = String.raw`(function(d){var h=location.hash;if(h==="#workshops")d.setAttribute("data-lesson-tab","workshops");else if(h==="#photos"||h.indexOf("#photos-")===0)d.setAttribute("data-lesson-tab","photos");else d.removeAttribute("data-lesson-tab")})(document.documentElement)`;

/**
 * "הרצאות | סדנאות" (DECISIONS 25.11): below lg, two tabs at the top of the Meetups page and one
 * panel at a time; from lg up, the two lists side by side in columns, with no tabs (user, 25.11).
 * Both panels are rendered on the server (the page stays
 * cached and readable without JS); which one shows is CSS on <html data-lesson-tab>.
 * Linkable: #lectures / #workshops / #photos (#photos-<meeting slug> picks the meeting).
 * Switching updates the hash without jumping the page.
 *
 * A third tab, "תמונות" (DECISIONS 03.12, placement A), is there when `photos` is given (members
 * only). With it, the tab strip shows from lg up too: הרצאות and סדנאות both stay lit while the two
 * columns show side by side; תמונות replaces the columns with the meeting photos.
 */
export function LessonTabs({
  lectures,
  workshops,
  photos,
  labels,
}: {
  lectures: ReactNode;
  workshops: ReactNode;
  /** The photos panel (members only); absent: two tabs only. */
  photos?: ReactNode;
  labels: { list: string; lectures: string; workshops: string; photos?: string };
}) {
  const TABS: LessonTab[] = photos ? ["lectures", "workshops", "photos"] : ["lectures", "workshops"];
  const [tab, setTab] = useState<LessonTab>("lectures");
  const refs = useRef<Record<LessonTab, HTMLButtonElement | null>>({ lectures: null, workshops: null, photos: null });

  useEffect(() => {
    const sync = () => {
      const next = fromHash(window.location.hash);
      setTab(next === "photos" && !photos ? "lectures" : next);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [photos]);

  // Keep the page mark in step with the tab; drop it when leaving the page.
  useEffect(() => {
    const root = document.documentElement;
    if (tab === "workshops" || tab === "photos") root.setAttribute("data-lesson-tab", tab);
    else root.removeAttribute("data-lesson-tab");
  }, [tab]);
  useEffect(() => () => document.documentElement.removeAttribute("data-lesson-tab"), []);

  function choose(next: LessonTab, focus = false) {
    setTab(next);
    // Linkable, without the jump an anchor would cause; keep the router's history state.
    window.history.replaceState(window.history.state, "", next === "photos" ? window.location.hash.startsWith("#photos") ? window.location.hash : "#photos" : `#${next}`);
    if (focus) refs.current[next]?.focus();
  }

  function onKey(e: KeyboardEvent<HTMLButtonElement>) {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const i = TABS.indexOf(tab);
    const step = e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    if (step) choose(TABS[(i + step + TABS.length) % TABS.length], true);
    else if (e.key === "Home") choose(TABS[0], true);
    else if (e.key === "End") choose(TABS[TABS.length - 1], true);
    else return;
    e.preventDefault();
  }

  // The home page's pixel glyphs (DECISIONS 25.11).
  const glyph = { lectures: "lecture", workshops: "build" } as const;
  // Selected look from the page mark, so it's right from the first paint.
  // From lg up both lists show together, so both tabs are lit unless the photos tab is chosen.
  const selectedLook = {
    lectures:
      "[:root:not([data-lesson-tab=workshops]):not([data-lesson-tab=photos])_&]:border-border-accent [:root:not([data-lesson-tab=workshops]):not([data-lesson-tab=photos])_&]:bg-brand-purple-deeper/45 [:root:not([data-lesson-tab=workshops]):not([data-lesson-tab=photos])_&]:text-fg lg:[:root:not([data-lesson-tab=photos])_&]:border-border-accent lg:[:root:not([data-lesson-tab=photos])_&]:bg-brand-purple-deeper/45 lg:[:root:not([data-lesson-tab=photos])_&]:text-fg",
    workshops:
      "[:root[data-lesson-tab=workshops]_&]:border-border-accent [:root[data-lesson-tab=workshops]_&]:bg-brand-purple-deeper/45 [:root[data-lesson-tab=workshops]_&]:text-fg lg:[:root:not([data-lesson-tab=photos])_&]:border-border-accent lg:[:root:not([data-lesson-tab=photos])_&]:bg-brand-purple-deeper/45 lg:[:root:not([data-lesson-tab=photos])_&]:text-fg",
    photos:
      "[:root[data-lesson-tab=photos]_&]:border-border-accent [:root[data-lesson-tab=photos]_&]:bg-brand-purple-deeper/45 [:root[data-lesson-tab=photos]_&]:text-fg",
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8" data-tab={tab} data-testid="lesson-tabs">
      <div
        role="tablist"
        aria-label={labels.list}
        className={cn(
          "grid w-full gap-1 rounded-lg border border-border bg-bg-deep/60 p-1 sm:w-fit",
          photos ? "grid-cols-3 sm:min-w-[30rem] lg:col-span-2" : "grid-cols-2 sm:min-w-[22rem] lg:hidden",
        )}
      >
        {TABS.map((id) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                refs.current[id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-controls={id}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => choose(id)}
              onKeyDown={onKey}
              data-testid={`tab-${id}`}
              className={cn(
                "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-transparent px-2 text-[0.9375rem] font-semibold sm:px-4 sm:text-base text-fg-muted transition-colors duration-150 hover:text-fg",
                selectedLook[id],
              )}
            >
              {id === "photos" ? <Images aria-hidden weight="duotone" className="size-4 shrink-0" /> : <PixelIcon glyph={glyph[id]} className="h-4 w-auto shrink-0" />}
              {labels[id]}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id="lectures"
        aria-labelledby="tab-lectures"
        tabIndex={0}
        className="grid scroll-mt-24 gap-4 rounded-sm [:root[data-lesson-tab=photos]_&]:hidden [:root[data-lesson-tab=workshops]_&]:hidden lg:[:root[data-lesson-tab=workshops]_&]:grid"
        data-testid="lessons-lectures"
      >
        {lectures}
      </div>
      <div
        role="tabpanel"
        id="workshops"
        aria-labelledby="tab-workshops"
        tabIndex={0}
        className="hidden scroll-mt-24 gap-4 rounded-sm [:root[data-lesson-tab=workshops]_&]:grid lg:[:root:not([data-lesson-tab=photos])_&]:grid"
        data-testid="lessons-workshops"
      >
        {workshops}
      </div>
      {photos && (
        <div
          role="tabpanel"
          id="photos"
          aria-labelledby="tab-photos"
          tabIndex={0}
          className="hidden scroll-mt-24 gap-4 rounded-sm lg:col-span-2 [:root[data-lesson-tab=photos]_&]:grid"
          data-testid="lessons-photos"
        >
          {photos}
        </div>
      )}
    </div>
  );
}
