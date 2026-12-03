"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { AnonPill, FeedbackForm, Thanks } from "./feedback-form";

/**
 * The one-time popup after a meeting (DECISIONS 03.12, look 1: one form; same family as what's-new C).
 * All three questions together, "send" and "אחר כך". Any way of closing it counts as seen (the caller
 * remembers that); the meeting-page card stays. Anonymous.
 */
export function FeedbackDialog({ eventId, title, onClose }: { eventId: string; title: string; onClose: () => void }) {
  const t = useTranslations("feedback");
  const ref = useRef<HTMLDialogElement>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-labelledby="fb-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-xl border border-border-accent bg-bg-raised p-0 text-fg backdrop:bg-bg-deep/80"
      data-testid="feedback-dialog"
      data-state={sent ? "thanks" : "form"}
    >
      <div className="relative grid gap-4 p-5 sm:p-6">
        <button type="button" onClick={close} aria-label={t("close")} className="absolute end-2 top-2 grid size-11 place-items-center rounded-md text-fg-muted hover:text-white" data-testid="feedback-x">
          <X aria-hidden className="size-5" />
        </button>
        {sent ? (
          <>
            <Thanks />
            <div>
              <button type="button" className="btn btn-primary h-11 px-5 text-sm" onClick={close} data-testid="feedback-done">
                {t("closeButton")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="eyebrow-he pe-10 text-brand-purple-soft">{t("afterMeeting", { title })}</p>
            <h2 id="fb-title" className="text-2xl leading-tight font-bold">
              {t("cardTitle")}
            </h2>
            <AnonPill />
            <FeedbackForm
              eventId={eventId}
              idPrefix="p"
              initial={{ score: 0, improve: "", keep: "" }}
              submitLabel={t("send")}
              onSent={() => setSent(true)}
              extra={
                <button type="button" className="btn btn-ghost h-11 px-5 text-sm" onClick={close} data-testid="feedback-later">
                  {t("later")}
                </button>
              }
            />
            <p className="text-xs text-fg-subtle">{t("popupNote")}</p>
          </>
        )}
      </div>
    </dialog>
  );
}
