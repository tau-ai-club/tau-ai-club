"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { myFeedback, saveAnswer, type MyFeedback } from "@/app/[locale]/feedback/actions";
import { AnonPill, FeedbackDialog, ScoreRow } from "./feedback-dialog";

const subscribe = () => () => {};
const isMember = () => /(?:^|;\s*)tau_member=1(?:;|$)/.test(document.cookie);
const useMemberHint = () => useSyncExternalStore(subscribe, isMember, () => false);

/**
 * The meeting-page card (DECISIONS 03.12, look 2): only the 1-5 score row. One tap saves the score and
 * opens the popup at the two note steps, each with "דילוג". The event page is cached HTML, so this is a
 * client island: it shows only to a member (the hint cookie) once the meeting has started, and asks the
 * server for the member's own answer. Anonymous to the founders.
 */
export function FeedbackCard({ eventId, title }: { eventId: string; title: string }) {
  const t = useTranslations("feedback");
  const member = useMemberHint();
  const [mine, setMine] = useState<MyFeedback | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
  const cur = mine ?? { score: 0, improve: "", keep: "" };

  async function pick(n: number) {
    setBusy(true);
    setError("");
    const r = await saveAnswer({ event_id: eventId, score: n, improve: cur.improve, keep: cur.keep }).catch(() => ({ ok: false, message: t("errorFailed") }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setMine({ ...cur, score: n });
    setOpen(true);
  }

  return (
    <section aria-labelledby="fb-card-title" className="grid gap-3 rounded-xl border border-border-accent bg-gradient-to-b from-brand-purple/10 to-bg-raised/60 p-5 shadow-[var(--highlight-top)]" data-testid="feedback-card" data-answered={cur.score > 0 ? "yes" : "no"}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="fb-card-title" className="text-xl font-bold text-fg">
          {t("cardTitle")}
        </h2>
        <AnonPill />
      </div>
      <p className="text-[0.9375rem] text-fg-muted">{t("scoreQuestion")}</p>
      <ScoreRow value={cur.score} onPick={(n) => void pick(n)} size="sm" disabled={busy} />
      <p className="text-sm text-fg-subtle" data-testid="feedback-card-note">
        {cur.score > 0 ? t("cardAnswered") : t("cardNote")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {open && <FeedbackDialog eventId={eventId} title={title} startStep={2} initial={{ score: cur.score, improve: cur.improve, keep: cur.keep }} onClose={() => { setOpen(false); void myFeedback(eventId).then(setMine).catch(() => {}); }} />}
    </section>
  );
}
