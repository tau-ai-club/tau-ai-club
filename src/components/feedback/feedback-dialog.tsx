"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, EyeOff, X } from "lucide-react";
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

/** The 1-5 score row (radio buttons). `big` is the popup's first step, `sm` the meeting-page card. */
export function ScoreRow({ value, onPick, size, disabled }: { value: number; onPick: (n: number) => void; size: "sm" | "big"; disabled?: boolean }) {
  const t = useTranslations("feedback");
  return (
    <div className="grid gap-1.5">
      <div role="radiogroup" aria-label={t("scoreQuestion")} className={cn("grid grid-cols-5 gap-2", size === "big" ? "max-w-[30rem]" : "max-w-[18rem]")} data-testid="score-row">
        {SCORES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={t("scoreLabel", { n })}
            disabled={disabled}
            onClick={() => onPick(n)}
            data-testid={`score-${n}`}
            className={cn(
              "grid aspect-square min-h-11 place-items-center rounded-lg border font-mono font-medium transition-[background-color,border-color,transform] duration-150 disabled:opacity-60",
              size === "big" ? "rounded-xl text-[2rem]" : "text-xl",
              value === n ? "-translate-y-0.5 border-brand-purple bg-brand-purple text-white shadow-[0_10px_24px_-10px_rgba(138,43,255,0.8)]" : "border-border-strong bg-surface text-fg-muted hover:border-brand-purple-soft hover:text-white",
            )}
          >
            <bdi>{n}</bdi>
          </button>
        ))}
      </div>
      <div className={cn("flex justify-between text-xs text-fg-subtle", size === "big" ? "max-w-[30rem]" : "max-w-[18rem]")}>
        <span className="font-mono">1</span>
        <span className="font-mono">{t("scaleTop")}</span>
      </div>
    </div>
  );
}

type Step = 1 | 2 | 3 | "thanks";

/**
 * The feedback popup (DECISIONS 03.12, look 2: step by step; same family as what's-new C). Step 1 is
 * the score (only when it starts from the one-time popup), step 2 "what could be better", step 3
 * "what to keep", each with "דילוג". A tap on the score saves it at once; the notes are sent at the end
 * (or when the popup is closed with notes typed). Anonymous: nothing here shows or sends a name.
 */
export function FeedbackDialog({
  eventId,
  title,
  startStep,
  initial,
  onClose,
}: {
  eventId: string;
  title: string;
  startStep: 1 | 2;
  initial: { score: number; improve: string; keep: string };
  onClose: () => void;
}) {
  const t = useTranslations("feedback");
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>(startStep);
  const [score, setScore] = useState(initial.score);
  const [improve, setImprove] = useState(initial.improve);
  const [keep, setKeep] = useState(initial.keep);
  const [saved, setSaved] = useState({ improve: initial.improve, keep: initial.keep });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function pick(n: number) {
    setBusy(true);
    setError("");
    setScore(n);
    const r = await saveAnswer({ event_id: eventId, score: n, improve: saved.improve, keep: saved.keep }).catch(() => ({ ok: false, message: t("errorFailed") }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setStep(2);
  }
  async function send() {
    setBusy(true);
    setError("");
    const r = await saveAnswer({ event_id: eventId, score, improve, keep }).catch(() => ({ ok: false, message: t("errorFailed") }));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setSaved({ improve, keep });
    setStep("thanks");
  }
  const close = () => ref.current?.close();
  // Closing with notes typed but not sent: send them quietly (the score is already saved).
  const onDialogClose = () => {
    if (score > 0 && step !== "thanks" && (improve !== saved.improve || keep !== saved.keep)) void saveAnswer({ event_id: eventId, score, improve, keep }).catch(() => {});
    onClose();
  };

  const bars = (
    <span className="inline-flex gap-1.5" dir="ltr" aria-label={typeof step === "number" ? t("stepOf", { n: step }) : undefined}>
      {[1, 2, 3].map((n) => (
        <i key={n} className={cn("h-1.5 w-[1.1rem] rounded-[2px]", typeof step === "number" && step > n ? "bg-brand-purple" : step === n ? "bg-brand-purple-soft" : step === "thanks" ? "bg-brand-purple" : "bg-brand-purple-deeper")} />
      ))}
    </span>
  );
  const textarea = (id: string, value: string, set: (v: string) => void, label: string) => (
    <div className="grid gap-2">
      <label htmlFor={id} className="font-semibold text-fg">
        {label} <span className="font-normal text-fg-subtle">{t("optional")}</span>
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => set(e.target.value)}
        maxLength={NOTE_MAX}
        rows={4}
        placeholder={t("placeholder")}
        data-testid={id}
        className="min-h-[5.5rem] w-full resize-y rounded-lg border border-border-strong bg-bg-deep px-3.5 py-3 leading-relaxed text-fg placeholder:text-fg-subtle focus-visible:outline-2 focus-visible:outline-brand-purple"
      />
    </div>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby="fb-title"
      onClose={onDialogClose}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] max-w-none rounded-xl border border-border-accent bg-bg-raised p-0 text-fg backdrop:bg-bg-deep/80"
      data-testid="feedback-dialog"
      data-step={step}
    >
      <div className="relative grid gap-4 p-5 sm:p-6">
        <button type="button" onClick={close} aria-label={t("close")} className="absolute end-2 top-2 grid size-11 place-items-center rounded-md text-fg-muted hover:text-white" data-testid="feedback-x">
          <X aria-hidden className="size-5" />
        </button>
        {step === "thanks" ? (
          <>
            <span className="grid size-12 place-items-center rounded-lg bg-brand-purple">
              <Check aria-hidden className="size-6 text-white" />
            </span>
            <h2 id="fb-title" className="text-2xl leading-tight font-bold">
              {t("thanksTitle")}
            </h2>
            <p className="text-fg-muted">{t("thanksBody")}</p>
            <div>
              <button type="button" className="btn btn-primary h-11 px-5 text-sm" onClick={close} data-testid="feedback-done">
                {t("closeButton")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="eyebrow-he pe-10 text-brand-purple-soft">{step === 1 ? t("afterMeeting", { title }) : t("scoreThanks", { n: score })}</p>
            {step === 1 && (
              <>
                <h2 id="fb-title" className="text-2xl leading-tight font-bold">
                  {t("cardTitle")}
                </h2>
                <p className="text-fg-muted">{t("scoreQuestion")}</p>
                <ScoreRow value={score} onPick={pick} size="big" disabled={busy} />
                <AnonPill />
                {bars}
                <div>
                  <button type="button" className="btn btn-ghost h-11 px-5 text-sm" onClick={close} data-testid="feedback-later">
                    {t("later")}
                  </button>
                </div>
              </>
            )}
            {step === 2 && (
              <>
                <h2 id="fb-title" className="text-2xl leading-tight font-bold">
                  {t("improveHeading")}
                </h2>
                {textarea("fb-improve", improve, setImprove, t("improveQuestion"))}
                {bars}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-primary h-11 px-6 text-sm" onClick={() => setStep(3)} data-testid="feedback-next">
                    {t("next")}
                  </button>
                  <button type="button" className="btn btn-ghost h-11 px-5 text-sm" onClick={() => setStep(3)} data-testid="feedback-skip">
                    {t("skip")}
                  </button>
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <h2 id="fb-title" className="text-2xl leading-tight font-bold">
                  {t("keepHeading")}
                </h2>
                {textarea("fb-keep", keep, setKeep, t("keepQuestion"))}
                {bars}
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} className="btn btn-primary h-11 px-6 text-sm" onClick={() => void send()} data-testid="feedback-send">
                    {t("send")}
                  </button>
                  <button type="button" disabled={busy} className="btn btn-ghost h-11 px-5 text-sm" onClick={() => void send()} data-testid="feedback-skip">
                    {t("skip")}
                  </button>
                </div>
                <AnonPill />
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive" data-testid="feedback-error">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
