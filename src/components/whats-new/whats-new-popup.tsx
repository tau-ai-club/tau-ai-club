"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { SiteUpdate } from "@/lib/whats-new/rules";
import { markUpdatesSeen, myUnseenUpdates } from "./whats-new-actions";
import { UpdateTile } from "./update-tile";

const subscribe = () => () => {};
const isMember = () => /(?:^|;\s*)tau_member=1(?:;|$)/.test(document.cookie);
const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);

/**
 * Popup C (designer, 03.12): one modal, once, only for big updates. A member who has unseen
 * entries gets them in one dialog on the first page they open; any way of closing it (later, a
 * tile's button, the link to the archive, Esc, the backdrop) marks everything seen, so it never
 * comes back for those entries. It's a client island in the layout, asked through a server action
 * only with the member hint, so public pages stay cached HTML and a guest sends no request. Not on
 * the archive itself or the log-in page.
 */
export function WhatsNewPopup() {
  const member = useMemberHint();
  const t = useTranslations("whatsNew");
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const [items, setItems] = useState<SiteUpdate[]>([]);
  const asked = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const skip = pathname.startsWith("/whats-new") || pathname.startsWith("/login");

  useEffect(() => {
    if (!member || skip || asked.current) return;
    asked.current = true;
    let live = true;
    myUnseenUpdates()
      .then((list) => {
        if (live && list.length > 0) setItems(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [member, skip]);

  useEffect(() => {
    const d = dialog.current;
    if (items.length > 0 && d && !d.open) d.showModal();
  }, [items]);

  if (items.length === 0) return null;
  const Arrow = locale === "he" ? ArrowLeft : ArrowRight;
  const done = () => {
    setItems([]);
    void markUpdatesSeen().catch(() => {});
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby="whats-new-title"
      onClose={done}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current?.close();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] max-w-none rounded-xl border border-brand-purple/50 bg-bg-raised p-0 text-fg backdrop:bg-bg-deep/80"
      data-testid="whats-new-popup"
    >
      <div className="grid gap-4 p-5">
        <div className="grid gap-1">
          <p className="eyebrow-he text-brand-purple-soft">{t("eyebrow")}</p>
          <h2 id="whats-new-title" className="text-xl font-bold">
            {t("popupTitle", { n: items.length })}
          </h2>
        </div>
        <ul className="grid gap-3">
          {items.map((u) => (
            <UpdateTile key={u.id} update={u} locale={locale} onNavigate={() => dialog.current?.close()} />
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="btn btn-ghost h-10 px-4 text-sm" onClick={() => dialog.current?.close()} data-testid="whats-new-later">
            {t("later")}
          </button>
          <Link href="/whats-new" onClick={() => dialog.current?.close()} className="inline-flex items-center gap-1.5 text-sm text-brand-purple-soft underline-offset-4 hover:underline">
            {t("allUpdates")}
            <Arrow aria-hidden className="size-4" />
          </Link>
        </div>
        <p className="text-xs text-fg-subtle">{t("note")}</p>
      </div>
    </dialog>
  );
}
