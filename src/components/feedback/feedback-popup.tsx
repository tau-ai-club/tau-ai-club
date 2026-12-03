"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { loc } from "@/lib/event-format";
import type { Locale } from "@/i18n/routing";
import { myPendingFeedback, type PendingFeedback } from "@/app/[locale]/feedback/actions";
import { FeedbackDialog } from "./feedback-dialog";

const subscribe = () => () => {};
const isMember = () => /(?:^|;\s*)tau_member=1(?:;|$)/.test(document.cookie);
const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);
const KEY = (id: string) => `tau_fb_popup:${id}`;

/**
 * The one-time popup after a meeting (DECISIONS 03.12). A member who hasn't answered the meeting that
 * ended in the last 7 days gets the popup once on this device (any way of closing it counts; the card
 * on the meeting page stays). A client island in the layout, only with the member hint, so public pages
 * stay cached HTML. Waits for the what's-new popup (one dialog at a time) and never shows on log-in.
 */
export function FeedbackPopup() {
  const member = useMemberHint();
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const [ev, setEv] = useState<NonNullable<PendingFeedback> | null>(null);
  const asked = useRef(false);
  const skip = pathname.startsWith("/login") || pathname.startsWith("/whats-new");

  useEffect(() => {
    if (!member || skip || asked.current) return;
    let live = true;
    const timer = setTimeout(() => {
      asked.current = true;
      if (document.querySelector('[data-testid="whats-new-popup"]')) return;
      myPendingFeedback()
        .then((e) => {
          if (!live || !e) return;
          try {
            if (localStorage.getItem(KEY(e.id))) return;
            localStorage.setItem(KEY(e.id), "1");
          } catch {
            // No storage (private window): it may show again next time; the card is the fallback.
          }
          setEv(e);
        })
        .catch(() => {});
    }, 1500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [member, skip]);

  if (!ev) return null;
  return <FeedbackDialog eventId={ev.id} title={loc(ev, "title", locale) ?? ""} startStep={1} initial={{ score: 0, improve: "", keep: "" }} onClose={() => setEv(null)} />;
}
