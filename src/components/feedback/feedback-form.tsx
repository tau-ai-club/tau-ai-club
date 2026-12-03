"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, EyeOff } from "lucide-react";
import { NOTE_MAX, SCORES } from "@/lib/feedback/rules";
import { cn } from "@/lib/utils";
import { saveAnswer } from "@/app/[locale]/feedback/actions";

/** The one-line "anonymous" pill: founders see answers without a name. */
export function AnonPill() {
  const t = useTranslations("feedback");
  return (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-border-accent px-2.5 py-1 text-[0.8125rem] text-brand-purple-softer">
      <EyeOff aria-hidden className="size-3.5" />
      {t("anonymousPill")}
    </span>
  );
}

export type Answer = { score: number; improve: string; keep: string };

/**
 * The feedback form (DECISIONS 03.12, look 1: one form): the 1-5 score (required) and the two notes
 * (optional) together, then "send". Used in the meeting-page card and in the popup after the meeting.
 * Sending is one server action that checks the rules again in the database. Anonymous: nothing here
 * shows or sends a name. `extra` is the popup's "later" button next to "send".
 */
export function FeedbackForm({
  eventId,
  initial,
  idPrefix,
  submitLabel,
  extra,
  onSent,
}: {
  eventId: string;
  initial: Answer;
  idPrefix: string;
  submitLabel: string;
  extra?: React.ReactNode;
  onSent: (a: Answer) => void;
}) {
  const t = useTranslations("feedback");
  const [score, setScore] = useState(initial.score);
  const [improve, setImprove] = useState(initial.improve);
  const [keep, setKeep] = useState(initial.keep);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (score < 1 || busy) return;
    setBusy(true);
    setError("");
    const r = await saveAnswer({ event_id: eventId, score, improve, keep }).catch(() => ({ ok: false, message: t("errorFailed") }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onSent({ score, improve: improve.trim(), keep: keep.trim() });
  }

  const note = (id: string, value: string, set: (v: string) => void, label: string, placeholder: string) => (
    <div className="grid gap-2">
      <label htmlFor={`${idPrefix}-${id}`} className="font-semibold text-fg">
        {label}
      </label>
      <textarea
        id={`${idPrefix}-${id}`}
        value={value}
        onChange={(e) => set(e.target.value)}
        maxLength={NOTE_MAX}
        rows={3}
        placeholder={placeholder}
        data-testid={`fb-${id}`}
        className="min-h-[5.5rem] w-full resize-y rounded-lg border border-border-strong bg-bg-deep px-3.5 py-3 leading-relaxed text-fg placeholder:text-fg-subtle focus-visible:outline-2 focus-visible:outline-brand-purple"
      />
    </div>
  );

  return (
    <form ref={form} onSubmit={submit} className="grid gap-4" data-testid="feedback-form">
      <div className="grid gap-2">
        <span className="font-semibold text-fg" id={`${idPrefix}-q1`}>
          {t("scoreQuestion")} <span className="font-normal text-fg-subtle">{t("scoreHint")}</span>
        </span>
        <div role="radiogroup" aria-labelledby={`${idPrefix}-q1`} className="grid max-w-[26rem] grid-cols-5 gap-2" data-testid="score-row">
          {SCORES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={score === n}
              aria-label={t("scoreLabel", { n })}
              onClick={() => setScore(n)}
              data-testid={`score-${n}`}
              className={cn(
                "grid aspect-square min-h-12 place-items-center rounded-lg border font-mono text-2xl font-medium transition-[background-color,border-color,transform] duration-150",
                score === n ? "-translate-y-0.5 border-brand-purple bg-brand-purple text-white shadow-[0_10px_24px_-10px_rgba(138,43,255,0.8)]" : "border-border-strong bg-surface text-fg-muted hover:border-brand-purple-soft hover:text-white",
              )}
            >
              <bdi>{n}</bdi>
            </button>
          ))}
        </div>
        <div className="flex max-w-[26rem] justify-between text-xs text-fg-subtle">
          <span className="font-mono">1</span>
          <span className="font-mono">{t("scaleTop")}</span>
        </div>
      </div>
      {note("improve", improve, setImprove, t("improveQuestion"), t("improvePlaceholder"))}
      {note("keep", keep, setKeep, t("keepQuestion"), t("keepPlaceholder"))}
      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="feedback-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={score < 1 || busy} className="btn btn-primary h-11 px-6 text-sm disabled:cursor-not-allowed disabled:opacity-45" data-testid="feedback-send">
          {submitLabel}
        </button>
        {extra}
        {score < 1 && <span className="text-sm text-fg-subtle">{t("needScore")}</span>}
      </div>
    </form>
  );
}

/** The "thank you" state of the card and the popup. */
export function Thanks({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("feedback");
  return (
    <div className="grid justify-items-start gap-3" data-testid="feedback-thanks">
      <span className="grid size-12 place-items-center rounded-lg bg-brand-purple">
        <Check aria-hidden className="size-6 text-white" />
      </span>
      <h3 className="text-xl font-bold text-fg">{t("thanksTitle")}</h3>
      <p className="text-fg-muted">{t("thanksBody")}</p>
      {children}
    </div>
  );
}
