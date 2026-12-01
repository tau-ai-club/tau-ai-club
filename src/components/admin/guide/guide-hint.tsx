"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { GUIDE_ITEMS, type GuideItem } from "@/lib/admin/guide";
import { cn } from "@/lib/utils";

/**
 * The hint bar on the real page an item of the setup list opens (approved mock B-setup-list/
 * 2-checklist-hints): "צעד N מתוך 4: …", hide the hints, or "סיימתי" (ticks the item and goes home).
 */
export function GuideHint({ item, finish }: { item: GuideItem; finish: (item: string) => Promise<{ ok: boolean }> }) {
  const t = useTranslations("guide");
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const n = GUIDE_ITEMS.indexOf(item) + 1;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-purple/60 bg-bg-raised p-3 sm:px-5" data-testid="guide-hint" role="region" aria-label={t("hintLabel")}>
      <p className="m-0 flex min-w-0 flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span aria-hidden className="flex gap-0.5">
          {GUIDE_ITEMS.map((x, i) => (
            <span key={x} className={cn("size-2.5 rounded-[2px]", i < n ? "bg-brand-purple" : "bg-border-strong")} />
          ))}
        </span>
        <span className="font-bold text-fg">{t("stepOf", { n, total: GUIDE_ITEMS.length })}</span>
        {t(`hint.${item}`)}
      </p>
      <span className="flex items-center gap-3">
        <button type="button" onClick={() => router.replace(pathname)} className="min-h-11 text-sm text-fg-muted underline underline-offset-4 hover:text-fg">
          {t("hideHints")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await finish(item);
              if (!res.ok) return setFailed(true);
              router.push("/admin");
            })
          }
          className="btn btn-primary h-11 px-4"
          data-testid="guide-finish"
        >
          {t("finished")}
        </button>
      </span>
      {failed && (
        <p role="alert" className="m-0 w-full text-sm text-destructive">
          {t("failed")}
        </p>
      )}
    </div>
  );
}
