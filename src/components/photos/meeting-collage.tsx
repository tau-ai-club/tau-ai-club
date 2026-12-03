"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, FolderOpen, X } from "lucide-react";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * The members' photo collage (DECISIONS 03.12, look A+B): A's stepped collage with thin diagonal lines
 * and photos in different sizes, plus B's rounded purple squares that carry only the meeting number,
 * date and title, and the Drive button. NO photo count anywhere. Each photo opens big in a dialog
 * (previous / next, Esc, arrow keys). The photos come from /api/photos/<id> (members only).
 * Columns: 2 on a phone, 3 or 4 on a desktop; the next column starts lower, like steps.
 */
export type CollageProps = {
  photos: { id: string }[];
  number: number;
  date: string;
  title: string;
  drive: string | null;
};

// A photo's box shape, cycled so the sizes stay varied whatever the real photo's shape (cropped to fit).
const RATIOS = [0.8, 1, 0.75, 1.33, 1, 1.25, 0.8, 1.5, 1, 0.75];
const STEPS: Record<number, number[]> = { 2: [0, 60], 3: [0, 104, 52], 4: [0, 112, 56, 152] };

type Item = { kind: "photo"; i: number; id: string; ratio: number } | { kind: "info" } | { kind: "drive" };

const subscribeWide = (cb: () => void) => {
  const q = matchMedia("(min-width: 1024px)");
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
const isWide = () => matchMedia("(min-width: 1024px)").matches;

/** Put the items in columns: the number square first, then each item in the shortest column. */
function arrange(photos: { id: string }[], cols: number, hasDrive: boolean): Item[][] {
  const out: Item[][] = Array.from({ length: cols }, () => []);
  const h = (STEPS[cols] ?? STEPS[2]).slice();
  out[0].push({ kind: "info" });
  h[0] += 116;
  const place = (item: Item, ratio: number, from = 0) => {
    let c = from;
    for (let k = from + 1; k < cols; k++) if (h[k] < h[c]) c = k;
    out[c].push(item);
    h[c] += 100 / ratio + 16;
  };
  photos.forEach((p, i) => {
    const ratio = RATIOS[i % RATIOS.length];
    place({ kind: "photo", i, id: p.id, ratio }, ratio);
    if (hasDrive && i === 4 && photos.length > 5) place({ kind: "drive" }, 1, 1);
  });
  if (hasDrive && photos.length <= 5) place({ kind: "drive" }, 1, 1);
  return out;
}

export function MeetingCollage({ photos, number, date, title, drive }: CollageProps) {
  const t = useTranslations("photos");
  const locale = useLocale() as Locale;
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const cols = wide ? (photos.length <= 5 ? 3 : 4) : 2;
  const columns = arrange(photos, cols, Boolean(drive));
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  // Thin diagonal lines between the corners of some tiles, behind them. Tiles have fixed shapes, so
  // the layout is known before the pictures load; recomputed when the box resizes.
  const draw = useCallback(() => {
    const c = box.current;
    const s = svg.current;
    if (!c || !s) return;
    const cr = c.getBoundingClientRect();
    const t = [...c.querySelectorAll<HTMLElement>("[data-tile]")].map((e) => {
      const r = e.getBoundingClientRect();
      return { l: r.left - cr.left, r: r.right - cr.left, t: r.top - cr.top, b: r.bottom - cr.top };
    });
    s.setAttribute("viewBox", `0 0 ${cr.width} ${cr.height}`);
    if (t.length < 5) {
      s.innerHTML = "";
      return;
    }
    const k = t.length;
    const L: [number, number, number, number][] = [
      [t[0].l, t[0].b, t[2].r, t[2].t],
      [t[1].r, t[1].t, t[k - 2].l, t[k - 2].b],
      [t[0].r, t[0].t, t[k - 1].l, t[k - 1].b],
      [t[2].l, t[2].t, t[Math.min(k - 1, 5)].r, t[Math.min(k - 1, 5)].b],
    ];
    s.innerHTML = L.map(([a, b, x, y]) => `<line x1="${a}" y1="${b}" x2="${x}" y2="${y}" stroke="currentColor" stroke-width="1"/>`).join("");
  }, []);
  useLayoutEffect(() => {
    draw();
    const c = box.current;
    if (!c) return;
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [draw, cols, photos.length, drive]);

  const Next = locale === "he" ? ChevronLeft : ChevronRight;
  const Prev = locale === "he" ? ChevronRight : ChevronLeft;

  return (
    <>
      <div ref={box} className="relative mt-6 flex items-start gap-3 sm:gap-4" data-testid="collage" data-cols={cols}>
        <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible text-brand-purple-soft/50" />
        {columns.map((col, c) => (
          <div key={c} className="relative z-10 flex min-w-0 flex-1 flex-col gap-3 sm:gap-4" style={{ marginBlockStart: (STEPS[cols] ?? STEPS[2])[c] }}>
            {col.map((it) => {
              if (it.kind === "info") {
                return (
                  <div key="info" data-tile data-testid="collage-info" className="grid aspect-square min-w-0 content-between gap-2 overflow-hidden rounded-xl bg-brand-purple p-3.5 text-white sm:p-4">
                    <span className="font-mono text-[3.5rem] leading-[0.9] font-medium sm:text-[clamp(3.5rem,8vw,6rem)]" dir="ltr">
                      {number}
                    </span>
                    <span className="text-[0.8125rem] leading-snug font-semibold sm:text-[0.9375rem]">
                      {t("meetingNo", { n: number })}
                      <small className="mt-0.5 block text-[0.8125rem] font-normal opacity-85">
                        <bdi>{date}</bdi> · {title}
                      </small>
                    </span>
                  </div>
                );
              }
              if (it.kind === "drive") {
                return (
                  <a
                    key="drive"
                    data-tile
                    data-testid="album-link"
                    href={drive ?? "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="grid aspect-square min-w-0 content-between gap-2 overflow-hidden rounded-xl border-[1.5px] border-brand-purple-soft p-3.5 text-brand-purple-softer no-underline transition-colors hover:bg-bg-raised sm:p-4"
                  >
                    <FolderOpen aria-hidden className="size-6" />
                    <b className="flex items-end gap-1.5 text-[0.8125rem] leading-snug sm:text-[0.9375rem]">
                      <ArrowUpRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
                      {t("driveFolder")}
                      <span className="sr-only"> {t("newTab")}</span>
                    </b>
                  </a>
                );
              }
              return (
                <button
                  key={it.id}
                  type="button"
                  data-tile
                  data-testid="meeting-photo"
                  onClick={() => setOpen(it.i)}
                  aria-label={t("openPhoto", { n: it.i + 1, title })}
                  style={{ aspectRatio: it.ratio }}
                  className="group relative block w-full overflow-hidden rounded-xl bg-bg-raised"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/photos/${it.id}`} alt={t("photoAlt", { title, n: it.i + 1 })} loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-105" />
                  <span aria-hidden className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_rgba(246,244,255,0.08)]" />
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {open !== null && (
        <Lightbox
          photos={photos}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
          title={title}
          number={number}
          date={date}
          drive={drive}
          Next={Next}
          Prev={Prev}
        />
      )}
    </>
  );
}

function Lightbox({
  photos, index, onIndex, onClose, title, number, date, drive, Next, Prev,
}: {
  photos: { id: string }[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  title: string;
  number: number;
  date: string;
  drive: string | null;
  Next: typeof ChevronLeft;
  Prev: typeof ChevronLeft;
}) {
  const t = useTranslations("photos");
  const locale = useLocale() as Locale;
  const ref = useRef<HTMLDialogElement>(null);
  const last = photos.length - 1;
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  // In Hebrew the next photo is to the left, as in every reading order of the page.
  const nextKey = locale === "he" ? "ArrowLeft" : "ArrowRight";
  const prevKey = locale === "he" ? "ArrowRight" : "ArrowLeft";
  const Close = X;
  return (
    <dialog
      ref={ref}
      aria-label={t("bigPhoto")}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === nextKey && index < last) onIndex(index + 1);
        else if (e.key === prevKey && index > 0) onIndex(index - 1);
      }}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      className="m-0 size-full max-h-none max-w-none bg-transparent p-0 text-fg backdrop:bg-bg-deep/95 backdrop:backdrop-blur-sm"
      data-testid="photo-open"
    >
      <div className="grid size-full grid-rows-[auto_1fr_auto] gap-2 p-3 sm:p-5">
        <div className="flex justify-end">
          <button type="button" onClick={() => ref.current?.close()} aria-label={t("close")} className="grid size-11 place-items-center rounded-full border border-border-strong bg-surface text-white" data-testid="photo-close">
            <Close aria-hidden className="size-5" />
          </button>
        </div>
        <div className="relative grid min-h-0 place-items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={photos[index].id} src={`/api/photos/${photos[index].id}`} alt={t("photoAlt", { title, n: index + 1 })} className="max-h-full max-w-full rounded-lg object-contain" />
          <button type="button" disabled={index >= last} onClick={() => onIndex(index + 1)} aria-label={t("nextPhoto")} className={cn("absolute start-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-border-strong bg-bg-deep/70 text-white disabled:opacity-30")} data-testid="photo-next">
            <Next aria-hidden className="size-5" />
          </button>
          <button type="button" disabled={index <= 0} onClick={() => onIndex(index - 1)} aria-label={t("prevPhoto")} className="absolute end-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-border-strong bg-bg-deep/70 text-white disabled:opacity-30" data-testid="photo-prev">
            <Prev aria-hidden className="size-5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[0.9375rem] text-fg-muted">
          <span>
            {t("meetingNo", { n: number })} · <bdi>{date}</bdi> · {title}
          </span>
          {drive && (
            <a href={drive} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 px-5 text-sm">
              {t("driveShort")}
              {locale === "he" ? <ArrowLeft aria-hidden /> : <ArrowRight aria-hidden />}
              <span className="sr-only"> {t("newTab")}</span>
            </a>
          )}
        </div>
      </div>
    </dialog>
  );
}
