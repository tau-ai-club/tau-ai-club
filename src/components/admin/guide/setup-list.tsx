"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { GUIDE_HREF, GUIDE_ITEMS, type GuideItem } from "@/lib/admin/guide";
import { cn } from "@/lib/utils";

/**
 * "להתחיל עם ניהול · N / 4" on the management home (DECISIONS 01.12, option B; mock
 * B-setup-list/1-home): four squares that fill as a founder does the real things. Each open item
 * opens its real page with hints; "הסתרה" hides the panel ("מדריך" in the menu brings it back).
 * When all four are done it shrinks to one line.
 */
export function SetupList({ done, locale, hide }: { done: GuideItem[]; locale: string; hide: () => Promise<{ ok: boolean }> }) {
  const t = useTranslations("guide");
  const router = useRouter();
  const [pending, start] = useTransition();
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;
  const next = GUIDE_ITEMS.find((i) => !done.includes(i)) ?? null;
  const dots = (
    <span aria-hidden className="flex gap-0.5">
      {GUIDE_ITEMS.map((x) => (
        <span key={x} className={cn("size-2.5 rounded-[2px]", done.includes(x) ? "bg-brand-purple" : "bg-border-strong")} />
      ))}
    </span>
  );
  const hideBtn = (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await hide();
          router.refresh();
        })
      }
      className="min-h-11 text-sm text-fg-muted underline underline-offset-4 hover:text-fg"
      data-testid="guide-hide"
    >
      {t("hide")}
    </button>
  );

  if (!next) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-purple/60 bg-bg-raised px-4 py-2 sm:px-5" data-testid="setup-list" data-state="done">
        <p className="m-0 flex items-center gap-3 font-bold text-fg">
          {dots}
          {t("allSet")}
        </p>
        {hideBtn}
      </section>
    );
  }

  return (
    <section aria-labelledby="setup-title" className="grid gap-4 rounded-lg border border-brand-purple/60 bg-bg-raised p-4 sm:p-6" data-testid="setup-list" data-state="open">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="setup-title" className="m-0 flex items-center gap-3 text-xl font-bold text-fg">
          {dots}
          {t("title")}
          <span className="font-mono text-sm font-normal text-fg-muted">
            <bdi dir="ltr">
              {done.length} / {GUIDE_ITEMS.length}
            </bdi>
          </span>
        </h2>
        {hideBtn}
      </div>
      <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {GUIDE_ITEMS.map((item) => {
          const isDone = done.includes(item);
          const current = item === next;
          // Phone: one row each (square, title); only the current item adds its line and its call to
          // action. From sm up, cards. "לעשות עכשיו" is on the current item only, at every width; the
          // other open items are tappable as a whole (designer, 01.12).
          return (
            <li
              key={item}
              className={cn(
                "relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg border bg-bg-deep px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)] sm:content-start sm:items-start sm:gap-2 sm:p-4",
                current ? "border-brand-purple" : "border-border-strong",
                !isDone && !current && "hover:border-brand-purple/60",
              )}
              data-testid="setup-item"
              data-done={isDone || undefined}
              data-current={current || undefined}
            >
              <span aria-hidden className={cn("inline-grid size-6 place-items-center rounded-[3px] border-2 border-brand-purple text-xs text-fg", isDone && "bg-brand-purple")}>
                {isDone ? "✓" : ""}
              </span>
              <p className={cn("m-0 font-bold", isDone ? "text-fg-muted line-through" : "text-fg")}>
                {!isDone && !current ? (
                  <Link href={GUIDE_HREF[item]} className="after:absolute after:inset-0 after:rounded-lg" data-testid="setup-open">
                    {t(`item.${item}.title`)}
                  </Link>
                ) : (
                  t(`item.${item}.title`)
                )}
                {isDone && <span className="sr-only"> ({t("itemDone")})</span>}
              </p>
              <p className={cn("col-start-2 m-0 text-sm text-fg-muted sm:col-start-1", !current && "hidden sm:block")}>{t(`item.${item}.body`)}</p>
              {current && (
                <Link href={GUIDE_HREF[item]} className="col-start-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-brand-purple-soft sm:col-start-1" data-testid="setup-do">
                  {t("doNow")}
                  <Arrow aria-hidden className="size-4" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      <p className="m-0 text-sm text-fg-subtle">{t("footer")}</p>
    </section>
  );
}
