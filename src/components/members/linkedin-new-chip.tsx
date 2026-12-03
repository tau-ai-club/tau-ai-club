"use client";

import { useTranslations } from "next-intl";
import { useLinkedinMarks } from "@/components/members/linkedin-marks";
import { cn } from "@/lib/utils";

/**
 * "3 new" on the members area's LinkedIn tab (DECISIONS 03.12): the people new in the last 14 days
 * that this viewer hasn't marked done. Hidden until this browser's marks are read, and at zero.
 */
export function LinkedinNewChip({ viewerId, ids, active }: { viewerId: string; ids: string[]; active: boolean }) {
  const t = useTranslations("directory");
  const marks = useLinkedinMarks(viewerId);
  const n = ids.filter((id) => !marks.done.includes(id)).length;
  if (!marks.ready || n === 0) return null;
  return (
    <span
      className={cn("rounded-md px-2 py-0.5 text-xs font-bold", active ? "bg-fg text-bg" : "bg-brand-purple text-fg")}
      data-testid="linkedin-new-chip"
    >
      {t("linkedinNewChip", { n })}
    </span>
  );
}
