"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { stillNew, useLinkedinMarks } from "@/components/members/linkedin-marks";
import { linkedinNews } from "./linkedin-news-action";

/**
 * "3 new on LinkedIn" inside the header's Members link (DECISIONS 03.12): the new people this
 * member hasn't marked done or put off with "not now". The server says who is new (for the caller
 * only); this browser's marks say what's left. A short "3" on phones, the full label from sm up.
 * Nothing (not even a placeholder) until both are known, at zero, or for anyone but a member.
 */
export function LinkedinNavBadge({ variant = "label" }: { variant?: "label" | "dot" }) {
  const t = useTranslations("directory");
  const [news, setNews] = useState<{ viewerId: string; ids: string[] } | null>(null);
  const marks = useLinkedinMarks(news?.viewerId ?? null);
  useEffect(() => {
    let live = true;
    linkedinNews()
      .then((r) => {
        if (live) setNews(r ?? null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!news || !marks.ready) return null;
  const n = stillNew(news.ids, marks).length;
  if (n === 0) return null;
  if (variant === "dot")
    return (
      <span data-testid="nav-linkedin-dot">
        <span aria-hidden className="block size-2 rounded-full bg-brand-purple-soft" />
        <span className="sr-only">{t("linkedinNewMenu", { n })}</span>
      </span>
    );
  return (
    <span className="rounded-full bg-brand-purple px-2 py-0.5 text-xs font-semibold text-fg" data-testid="nav-linkedin-new">
      <span aria-hidden className="sm:hidden">
        {n}
      </span>
      <span className="max-sm:sr-only">{t("linkedinNewMenu", { n })}</span>
    </span>
  );
}
