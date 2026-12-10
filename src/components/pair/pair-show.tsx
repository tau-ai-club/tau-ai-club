"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Maximize, Minimize, Pause, Play, X } from "lucide-react";
import { Link } from "@/components/pair/site-nav";
import { BidiText, MemberAvatar, ProfileSubline, cn } from "@/components/pair/site-ui";
import { FADE_MS, REFRESH_MS, SLIDE_MS, stepSlide, type ShowSlide } from "@/lib/pair/show";

export type PairShowLabels = {
  pause: string;
  play: string;
  prev: string;
  next: string;
  fullscreen: string;
  exitFullscreen: string;
  close: string;
  /** "Conversation {n} of {total}", for screen readers only (no number on screen, Yair 10.12). */
  slide: string;
};

/**
 * The projection screen: one conversation per slide over the whole window, a new one every 10
 * seconds with a soft fade, looping. Space pauses, the arrows step, and the controls stay dim
 * until pointed at. Every half hour the page re-reads itself so the signed photos never expire.
 */
export function PairShow({
  title,
  slides,
  dir,
  backHref,
  labels,
}: {
  title: string;
  slides: ShowSlide[];
  dir: "rtl" | "ltr";
  backHref: string;
  labels: PairShowLabels;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [fading, setFading] = useState(false);
  const [run, setRun] = useState(0); // restarts the progress bar
  const [full, setFull] = useState(false);
  const pendingStep = useRef<number | null>(null);
  const count = slides.length;
  // After a refresh the list can shrink: stay on a slide that exists.
  const lastIndex = Math.max(count - 1, 0);
  const i = Math.min(index, lastIndex);
  const slide = slides[i];

  // Fade the slide out, swap it, fade the new one in. One step at a time: presses during a fade
  // are ignored. With reduced motion the swap is instant (docs/RULES.md: "reduced motion means static").
  const go = useCallback(
    (by: number) => {
      if (pendingStep.current !== null) return;
      const swap = () => {
        pendingStep.current = null;
        setIndex((cur) => stepSlide(Math.min(cur, lastIndex), by, count));
        setRun((r) => r + 1);
        setFading(false);
      };
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return swap();
      setFading(true);
      pendingStep.current = window.setTimeout(swap, FADE_MS);
    },
    [count, lastIndex],
  );
  useEffect(
    () => () => {
      if (pendingStep.current !== null) window.clearTimeout(pendingStep.current);
    },
    [],
  );

  // Auto-advance; restarts whenever the slide changes or the show resumes.
  useEffect(() => {
    if (paused || count < 2) return;
    const t = window.setTimeout(() => go(1), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [paused, run, count, go]);

  // A long show: fresh signed photo URLs (and any edits) before the old ones expire.
  useEffect(() => {
    const t = window.setInterval(() => router.refresh(), REFRESH_MS);
    return () => window.clearInterval(t);
  }, [router]);

  // The screen covers the page: no page scroll behind it.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggle = useCallback(() => {
    setPaused((p) => !p);
    setRun((r) => r + 1);
  }, []);
  // "Next" points the way the page reads: left in Hebrew, right in English.
  const nextKey = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
  const prevKey = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      // Space always pauses, even with focus on a control (Enter still presses it).
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === nextKey) go(1);
      else if (e.key === prevKey) go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, toggle, nextKey, prevKey]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.().catch(() => {});
  };

  const PrevIcon = dir === "rtl" ? ChevronRight : ChevronLeft;
  const NextIcon = dir === "rtl" ? ChevronLeft : ChevronRight;
  const trio = (slide?.people.length ?? 0) > 2;
  const ctrl =
    "inline-flex size-11 items-center justify-center rounded-md border border-border bg-bg/70 text-fg-muted transition-colors hover:text-fg focus-visible:text-fg";

  return (
    <div ref={rootRef} dir={dir} className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-bg text-fg" data-testid="pair-show">
      <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-10 sm:pt-8">
        <h1 className="min-w-0 text-[clamp(1rem,2.2vw,1.75rem)] font-semibold text-fg-muted">
          <BidiText text={title} />
        </h1>
        <Link href={backHref} aria-label={labels.close} className={cn(ctrl, "shrink-0 opacity-40 hover:opacity-100 focus-visible:opacity-100")}>
          <X aria-hidden className="size-5" />
        </Link>
      </header>

      <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-4 py-6 sm:px-10">
        {slide && (
          <section
            aria-label={labels.slide.replace("{n}", String(i + 1)).replace("{total}", String(count))}
            className={cn(
              "flex w-full max-w-6xl flex-col items-center justify-center gap-3 transition-[opacity,translate] ease-out-quint motion-reduce:transition-none sm:flex-row sm:items-stretch sm:gap-[clamp(0.75rem,2vw,2rem)]",
              fading ? "translate-y-2.5 opacity-0" : "translate-y-0 opacity-100",
            )}
            style={{ transitionDuration: `${FADE_MS}ms` }}
            data-testid="pair-show-slide"
          >
            {slide.people.map((p, k) => (
              <div key={p.id} className="contents">
                {k > 0 && (
                  <span aria-hidden className="self-center text-[clamp(2.25rem,5vw,4.5rem)] leading-none">
                    🤝
                  </span>
                )}
                <article
                  className={cn(
                    "flex w-full max-w-xs flex-col items-center justify-center gap-3 rounded-lg border border-border bg-bg-raised px-5 py-6 text-center sm:px-6 sm:py-8",
                    trio ? "sm:w-[clamp(11rem,24vw,18rem)]" : "sm:w-[clamp(13rem,28vw,21rem)]",
                  )}
                >
                  <MemberAvatar
                    name={p.name}
                    src={p.photo}
                    size={trio ? 128 : 152}
                    className="max-sm:size-20! max-sm:text-2xl!"
                  />
                  <h2 className="text-[clamp(1.25rem,2.4vw,2.25rem)] leading-tight font-semibold text-fg">
                    <bdi>{p.name}</bdi>
                  </h2>
                  <ProfileSubline parts={p.parts} className="text-[clamp(0.875rem,1.3vw,1.25rem)] text-fg-subtle" />
                </article>
              </div>
            ))}
          </section>
        )}
      </div>

      <footer className="flex items-end justify-between gap-4 px-5 pb-6 sm:px-10 sm:pb-8">
        <div className="flex gap-2 opacity-40 transition-opacity hover:opacity-100 focus-within:opacity-100">
          <button type="button" onClick={toggle} aria-label={paused ? labels.play : labels.pause} className={ctrl}>
            {paused ? <Play aria-hidden className="size-5" /> : <Pause aria-hidden className="size-5" />}
          </button>
          <button type="button" onClick={() => go(-1)} aria-label={labels.prev} className={ctrl} disabled={count < 2}>
            <PrevIcon aria-hidden className="size-5" />
          </button>
          <button type="button" onClick={() => go(1)} aria-label={labels.next} className={ctrl} disabled={count < 2}>
            <NextIcon aria-hidden className="size-5" />
          </button>
          <button type="button" onClick={toggleFull} aria-label={full ? labels.exitFullscreen : labels.fullscreen} className={ctrl}>
            {full ? <Minimize aria-hidden className="size-5" /> : <Maximize aria-hidden className="size-5" />}
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small static brand mark */}
        <img src="/brand/logo-mark.png" alt="" aria-hidden className="h-auto w-[clamp(4.5rem,8vw,7.5rem)] shrink-0" />
      </footer>

      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-border/60 motion-reduce:hidden">
        {count > 1 && (
          <div
            key={`${i}-${run}-${paused}`}
            // No logical origin-* in Tailwind: the bar grows from the side the page starts on.
            className={cn("h-full bg-brand-purple", dir === "rtl" ? "origin-right" : "origin-left")}
            style={{ animation: paused ? "none" : `pair-show-progress ${SLIDE_MS}ms linear forwards`, transform: paused ? "scaleX(0)" : undefined }}
          />
        )}
      </div>
      <style>{"@keyframes pair-show-progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}"}</style>
    </div>
  );
}
