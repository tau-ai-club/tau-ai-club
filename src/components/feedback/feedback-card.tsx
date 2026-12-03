"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { myFeedback, type MyFeedback } from "@/app/[locale]/feedback/actions";
import { AnonPill, FeedbackForm, Thanks } from "./feedback-form";

const subscribe = () => () => {};
const isMember = () => /(?:^|;\s*)tau_member=1(?:;|$)/.test(document.cookie);
const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);

/**
 * The meeting-page card (DECISIONS 03.12, look 1: one form): the three questions together, score
 * required, notes optional. The event page is cached HTML, so this is a client island: it shows only to a
 * member (the hint cookie) once the meeting has started, and asks the server for the member's own
 * answer. After sending it says thanks, with a button to change the answer. Anonymous to the founders.
 */
export function FeedbackCard({ eventId }: { eventId: string }) {
  const t = useTranslations("feedback");
  const member = useMemberHint();
  const [mine, setMine] = useState<MyFeedback | undefined>(undefined);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!member) return;
    let live = true;
    myFeedback(eventId)
      .then((m) => live && setMine(m))
      .catch(() => live && setMine(null));
    return () => {
      live = false;
    };
  }, [member, eventId]);

  if (!member || mine === undefined) return null;
  const answered = mine !== null;
  return (
    <section aria-labelledby="fb-card-title" className="grid gap-4 rounded-xl border border-border-accent bg-gradient-to-b from-brand-purple/10 to-bg-raised/60 p-5 shadow-[var(--highlight-top)]" data-testid="feedback-card" data-answered={answered ? "yes" : "no"}>
      {answered && !editing ? (
        <Thanks>
          <button type="button" className="btn btn-ghost h-11 px-5 text-sm" onClick={() => setEditing(true)} data-testid="feedback-change">
            {t("change")}
          </button>
        </Thanks>
      ) : (
        <>
          <div className="grid gap-1.5">
            <h2 id="fb-card-title" className="text-xl font-bold text-fg">
              {t("cardTitle")}
            </h2>
            <p className="text-[0.9375rem] text-fg-muted">{t("cardIntro")}</p>
          </div>
          <AnonPill />
          <FeedbackForm
            eventId={eventId}
            idPrefix="c"
            initial={mine ?? { score: 0, improve: "", keep: "" }}
            submitLabel={answered ? t("update") : t("send")}
            onSent={(a) => {
              setMine(a);
              setEditing(false);
            }}
          />
        </>
      )}
    </section>
  );
}
