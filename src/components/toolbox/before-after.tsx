"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { toolImageUrl } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

type Side = { path: string | null; text: string | null };

/**
 * What the tool did: a before / after (DECISIONS 04.12). Two screenshots with a slider (a toggle on
 * a phone), or two short text boxes. The images are plain <img> from the public bucket; members' texts
 * are plain text (React escapes them). The comparison itself is always left (before) to right (after),
 * whatever the page's language, like every before / after slider; the labels are in words.
 */
export function BeforeAfter({ before, after, title, className }: { before: Side; after: Side; title: string; className?: string }) {
  const t = useTranslations("toolbox");
  const bSrc = toolImageUrl(before.path);
  const aSrc = toolImageUrl(after.path);
  if (bSrc && aSrc) return <ImagePair bSrc={bSrc} aSrc={aSrc} title={title} className={className} />;
  if (before.text && after.text) {
    return (
      <div className={cn("grid gap-3 sm:grid-cols-2", className)} data-testid="before-after-text">
        {(
          [
            [t("beforeLabel"), before.text, "border-border-strong"],
            [t("afterLabel"), after.text, "border-brand-purple"],
          ] as const
        ).map(([label, text, edge]) => (
          <figure key={label} className={cn("m-0 grid gap-2 rounded-xl border bg-bg-deep p-4", edge)}>
            <figcaption className="text-xs font-bold tracking-wide text-brand-purple-soft">{label}</figcaption>
            <p dir="auto" className="m-0 text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-fg">
              {text}
            </p>
          </figure>
        ))}
      </div>
    );
  }
  return null;
}

function ImagePair({ bSrc, aSrc, title, className }: { bSrc: string; aSrc: string; title: string; className?: string }) {
  const t = useTranslations("toolbox");
  const id = useId();
  const [pos, setPos] = useState(50);
  // The phone's toggle: one picture at a time.
  const [one, setOne] = useState<"before" | "after">("after");

  const label = (text: string, side: "start" | "end") => (
    <span className={cn("pointer-events-none absolute top-2 rounded-md bg-bg/80 px-2 py-0.5 text-xs font-bold text-fg", side === "start" ? "left-2" : "right-2")}>{text}</span>
  );
  return (
    <div className={cn("grid gap-2", className)} data-testid="before-after-images">
      {/* From sm up: the slider. */}
      <div dir="ltr" className="relative hidden aspect-[16/10] overflow-hidden rounded-xl border border-border-accent bg-bg-deep select-none sm:block" data-testid="ba-slider">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={aSrc} alt={t("afterAlt", { title })} className="absolute inset-0 size-full object-contain" draggable={false} loading="lazy" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bSrc} alt={t("beforeAlt", { title })} className="absolute inset-0 size-full object-contain" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} draggable={false} loading="lazy" />
        {label(t("beforeLabel"), "start")}
        {label(t("afterLabel"), "end")}
        <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-brand-purple-soft shadow-[0_0_12px_var(--brand-purple)]" style={{ left: `${pos}%` }}>
          <span className="absolute top-1/2 left-1/2 size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-brand-purple-soft bg-bg" />
        </span>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label={t("compareLabel")}
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          data-testid="ba-range"
        />
      </div>
      {/* On a phone: a toggle. */}
      <div className="grid gap-2 sm:hidden" data-testid="ba-toggle">
        <div role="group" aria-label={t("compareToggle")} className="grid grid-cols-2 gap-1 rounded-lg border border-border-strong p-1">
          {(["before", "after"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={one === k}
              onClick={() => setOne(k)}
              className={cn("min-h-10 rounded-md text-sm font-bold transition-colors", one === k ? "bg-brand-purple text-white" : "text-fg-muted")}
            >
              {k === "before" ? t("beforeLabel") : t("afterLabel")}
            </button>
          ))}
        </div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border-accent bg-bg-deep">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={one === "before" ? bSrc : aSrc} alt={one === "before" ? t("beforeAlt", { title }) : t("afterAlt", { title })} className="size-full object-contain" loading="lazy" />
        </div>
      </div>
    </div>
  );
}
