"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { MemberSquare, Standing } from "@/lib/admin/home-rules";
import { cn } from "@/lib/utils";

const SQUARE: Record<Standing, string> = {
  reached: "bg-brand-purple",
  on_track: "bg-brand-purple",
  close: "border-2 border-fg-muted bg-transparent",
  cannot: "bg-destructive",
};
const REASON: Record<Standing, "reasonReached" | "reasonOnTrack" | "reasonClose" | "reasonCannot"> = {
  reached: "reasonReached",
  on_track: "reasonOnTrack",
  close: "reasonClose",
  cannot: "reasonCannot",
};

/**
 * Attendance as one square per member (DECISIONS 01.12, idea 4) against the rule of 6. Every square
 * is a button named with the member and where they stand; tapping one opens who and why under the
 * grid. The legend says each colour in words, with its count.
 */
export function MemberSquares({ members, locale }: { members: readonly MemberSquare[]; locale: string }) {
  const t = useTranslations("manageHome");
  const [open, setOpen] = useState<string | null>(null);
  const sel = members.find((m) => m.id === open) ?? null;
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;
  const count = (s: Standing[]) => members.filter((m) => s.includes(m.standing)).length;

  if (members.length === 0) return <p className="m-0 text-fg-muted">{t("noMembers")}</p>;
  return (
    <div className="grid gap-4">
      <ul aria-label={t("membersLabel")} className="flex flex-wrap gap-1.5" data-testid="member-squares">
        {members.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              aria-pressed={open === m.id}
              aria-label={`${m.name}: ${t(REASON[m.standing])}`}
              onClick={() => setOpen(open === m.id ? null : m.id)}
              className={cn("block size-7 rounded-[3px] transition-transform hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-fg", SQUARE[m.standing])}
              data-standing={m.standing}
            />
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted" data-testid="member-legend">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[2px] bg-brand-purple" />
          {t("legendOk", { n: count(["reached", "on_track"]) })}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[2px] border-2 border-fg-muted" />
          {t("legendClose", { n: count(["close"]) })}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-[2px] bg-destructive" />
          {t("legendCannot", { n: count(["cannot"]) })}
        </li>
      </ul>
      <div aria-live="polite">
        {sel && (
          <div
            className={cn("grid gap-1.5 rounded-lg border bg-bg-deep p-4", sel.standing === "cannot" ? "border-destructive/70" : "border-border-strong")}
            data-testid="member-detail"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="m-0 font-bold text-fg">{sel.name}</p>
              <button type="button" onClick={() => setOpen(null)} aria-label={t("closeDetail")} className="-m-2 inline-flex size-11 items-center justify-center text-fg-muted hover:text-fg">
                <X aria-hidden className="size-4" />
              </button>
            </div>
            <p className="m-0 text-sm text-fg-muted">{t("memberCount", { attended: sel.attended, left: sel.left })}</p>
            <p className={cn("m-0 text-sm", sel.standing === "cannot" ? "font-semibold text-destructive" : "text-fg-muted")}>{t(REASON[sel.standing])}</p>
            <Link href={`/admin/attendance/${sel.id}`} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm text-brand-purple-soft underline-offset-4 hover:underline">
              {t("toProfile")}
              <Arrow aria-hidden className="size-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
