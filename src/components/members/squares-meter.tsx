"use client";

import { useEffect, useId, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { animate } from "motion";
import { SQ_CELLS, SQ_H, SQ_W } from "@/components/members/tau-squares";

/**
 * The members page meter (DECISIONS 03.12, "המדף שלי"): the TAU AI mark drawn from small rounded
 * squares. Empty squares are outlines, filled ones glow; the number of filled squares follows the
 * share of LinkedIn connections made (n of total). The fill order is fixed (left to right with a
 * little scatter, seeded), so the same count always looks the same. When a person is marked the
 * newly filled squares pop in one after another (spring) and the number counts up. Reduced motion:
 * no animation, the new state just appears. The first state after the marks load is not animated.
 */

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The order the squares fill in: rank[i] is the position of cell i (0 = first to fill). */
const RANK: number[] = (() => {
  const r = rng(11);
  const keys = SQ_CELLS.map((c, i) => ({ i, k: c[0] / SQ_W + (1 - c[1] / SQ_H) * 0.22 + r() * 0.16 }));
  keys.sort((a, b) => a.k - b.k);
  const rank: number[] = [];
  keys.forEach((o, j) => (rank[o.i] = j));
  return rank;
})();

const filledCount = (n: number, total: number) => (total > 0 ? Math.round((SQ_CELLS.length * Math.min(n, total)) / total) : 0);
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SquaresMeter({ n, total, ready, height, label, children }: { n: number; total: number; ready: boolean; height: number; label: string; children?: ReactNode }) {
  const gid = useId().replace(/:/g, "");
  const k = filledCount(n, total);
  const svg = useRef<SVGSVGElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ n: number; k: number } | null>(null);

  useEffect(() => {
    if (!ready) return;
    const before = prev.current;
    prev.current = { n, k };
    if (!before || reduced() || before.n === n) return;
    const stops: Array<{ stop: () => void }> = [];
    if (num.current) {
      const el = num.current;
      stops.push(animate(before.n, n, { duration: 0.9, ease: "easeOut", onUpdate: (v) => (el.textContent = String(Math.round(v))) }));
    }
    if (svg.current && k > before.k) {
      svg.current.querySelectorAll<SVGRectElement>("rect[data-r]").forEach((r) => {
        const rk = Number(r.dataset.r);
        if (rk >= before.k && rk < k && r.dataset.on === "1") {
          stops.push(animate(r, { opacity: [0, 1], scale: [0, 1.7, 1] }, { duration: 0.55, delay: (rk - before.k) * 0.028, ease: [0.2, 0.9, 0.3, 1.25] }));
        }
      });
      stops.push(animate(svg.current, { filter: ["brightness(1.6)", "brightness(1)"] }, { duration: 0.9 }));
    }
    return () => stops.forEach((s) => s.stop());
  }, [n, k, ready]);

  const full = total > 0 && n >= total;
  const { empty, filled } = useMemo(() => {
    const e: number[] = [];
    const f: number[] = [];
    SQ_CELLS.forEach((_, i) => (RANK[i] < k ? f : e).push(i));
    return { empty: e, filled: f };
  }, [k]);
  const rect = (i: number, on: boolean) => {
    const [x, y, tone] = SQ_CELLS[i];
    return (
      <rect
        key={i}
        data-r={RANK[i]}
        data-on={on ? "1" : "0"}
        x={x + 0.08}
        y={y + 0.08}
        width={0.84}
        height={0.84}
        rx={0.17}
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
        fill={on ? `url(#${gid}${tone ? "p" : "w"})` : "none"}
        stroke={on ? undefined : `color-mix(in srgb, ${tone ? "var(--brand-purple-soft)" : "var(--fg)"} ${tone ? 34 : 20}%, transparent)`}
        strokeWidth={on ? undefined : 0.07}
      />
    );
  };
  const aspect = (SQ_W + 0.6) / (SQ_H + 0.6);

  return (
    <span className="flex w-full items-center gap-4" style={{ "--meter-h-sm": `${height}px`, "--meter-h": `${Math.round(height * 1.25)}px` } as CSSProperties} data-testid="members-meter" data-n={n} data-total={total} data-filled={k}>
      <svg
        ref={svg}
        viewBox={`-.3 -.3 ${SQ_W + 0.6} ${SQ_H + 0.6}`}
        style={{ aspectRatio: aspect, overflow: "visible" }}
        className="block h-[var(--meter-h-sm)] w-auto max-w-full shrink-0 sm:h-[var(--meter-h)]"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient id={`${gid}p`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--brand-purple-softer)" }} />
            <stop offset="1" style={{ stopColor: "var(--brand-purple-deep)" }} />
          </linearGradient>
          <linearGradient id={`${gid}w`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--fg)" }} />
            <stop offset="1" style={{ stopColor: "var(--brand-lilac)" }} />
          </linearGradient>
        </defs>
        {empty.map((i) => rect(i, false))}
        <g
          style={{
            filter: full
              ? "drop-shadow(0 0 .4px var(--brand-purple-soft)) drop-shadow(0 0 12px color-mix(in srgb, var(--brand-purple) 75%, transparent))"
              : "drop-shadow(0 0 .35px var(--brand-purple)) drop-shadow(0 0 5px color-mix(in srgb, var(--brand-purple) 35%, transparent))",
          }}
        >
          {filled.map((i) => rect(i, true))}
        </g>
      </svg>
      <span className="grid min-w-0 flex-1 gap-1">
        <span dir="ltr" className="flex w-fit items-baseline gap-1 leading-[0.9] font-extrabold tracking-tight text-fg tabular-nums">
          <span ref={num} className="text-[1.9rem] sm:text-[2.4rem]" data-testid="members-meter-n">
            {n}
          </span>
          <span className="text-base font-bold text-fg-subtle">/{total}</span>
        </span>
        {children}
      </span>
    </span>
  );
}
