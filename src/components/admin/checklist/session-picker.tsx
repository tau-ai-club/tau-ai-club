"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { CHECKLIST_PATH } from "@/lib/admin/checklist-rules";

export type PickerSession = { id: string; label: string; next: boolean };

/**
 * The session picker above the steps (approved mock checklist/view): previous, a list of every
 * session of the season ("◆" marks the next one), next.
 */
export function SessionPicker({ sessions, current, locale, labels }: { sessions: PickerSession[]; current: string; locale: string; labels: { prev: string; next: string; pick: string } }) {
  const router = useRouter();
  const i = sessions.findIndex((s) => s.id === current);
  const prev = sessions[i - 1];
  const next = sessions[i + 1];
  // In Hebrew "previous" points right (the start of the line), "next" left.
  const PrevIcon = locale === "he" ? ArrowRight : ArrowLeft;
  const NextIcon = locale === "he" ? ArrowLeft : ArrowRight;
  const arrow = "inline-grid size-11 shrink-0 place-items-center rounded-full border border-border-strong text-fg-muted hover:border-brand-purple hover:text-fg";
  return (
    <div className="flex min-w-0 items-center gap-2" data-testid="session-picker">
      {prev ? (
        <Link href={`${CHECKLIST_PATH}/${prev.id}`} className={arrow} aria-label={`${labels.prev}: ${prev.label}`} data-testid="picker-prev">
          <PrevIcon aria-hidden className="size-4" />
        </Link>
      ) : (
        <span className={`${arrow} opacity-30`} aria-hidden>
          <PrevIcon className="size-4" />
        </span>
      )}
      <select
        aria-label={labels.pick}
        value={current}
        onChange={(e) => router.push(`${CHECKLIST_PATH}/${e.target.value}`)}
        className="h-11 min-w-0 max-w-[min(22rem,60vw)] truncate rounded-full border border-brand-purple bg-bg-deep/60 px-4 text-[0.9375rem] text-fg"
        data-testid="picker-select"
      >
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {s.next ? `◆ ${s.label}` : s.label}
          </option>
        ))}
      </select>
      {next ? (
        <Link href={`${CHECKLIST_PATH}/${next.id}`} className={arrow} aria-label={`${labels.next}: ${next.label}`} data-testid="picker-next">
          <NextIcon aria-hidden className="size-4" />
        </Link>
      ) : (
        <span className={`${arrow} opacity-30`} aria-hidden>
          <NextIcon className="size-4" />
        </span>
      )}
    </div>
  );
}
