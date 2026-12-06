"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { hintClass, inputClass } from "@/components/admin/styles";
import { PixelIcon } from "@/components/home/pixel-icon";
import { hideProject, reportProject, toggleProjectVote } from "@/app/[locale]/projects/actions";
import { REPORT_KINDS, type ReportKind } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

/**
 * The project page's member actions: "שימושי" (one like each), edit (a builder), the report flag (a reason from a short
 * list and an optional note), and "hide" (a builder takes it down). Projects are for members, so everyone here is signed
 * in; the buttons are only buttons: every action is checked on the server and in the database.
 */
export function ProjectActions({ id, slug, votes, voted: votedIn, builder }: { id: string; slug: string; votes: number; voted: boolean; builder: boolean }) {
  const t = useTranslations("projects");
  const tt = useTranslations("toolbox");
  const [count, setCount] = useState(votes);
  const [voted, setVoted] = useState(votedIn);
  const [pending, start] = useTransition();
  const [reporting, setReporting] = useState(false);
  const [kind, setKind] = useState<ReportKind | "">("");
  const [note, setNote] = useState("");
  const [reportMsg, setReportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 text-[0.9375rem] font-semibold transition-colors duration-150 disabled:opacity-60";

  function vote() {
    const next = !voted;
    setVoted(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    start(async () => {
      const r = await toggleProjectVote(id);
      if (!r.ok) {
        setVoted(!next);
        setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      } else if (typeof r.count === "number") {
        setVoted(r.on);
        setCount(r.count);
      }
    });
  }

  async function sendReport() {
    if (!kind) return setReportMsg({ ok: false, text: tt("reportKindRequired") });
    const r = await reportProject(id, kind, note);
    setReportMsg({ ok: r.ok, text: r.message });
    if (r.ok) {
      setReporting(false);
      setKind("");
      setNote("");
    }
  }

  return (
    <div className="grid gap-3" data-testid="project-actions">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={vote}
          disabled={pending}
          aria-pressed={voted}
          title={tt("usefulAria", { n: count })}
          className={cn(btn, voted ? "border-brand-purple bg-brand-purple/30 text-fg" : "border-border-strong text-fg-muted enabled:hover:border-border-accent enabled:hover:text-fg")}
          data-testid="project-vote"
        >
          <PixelIcon glyph="like" className="h-4 w-auto" />
          {tt("useful")}
          <bdi className="font-mono text-base" data-testid="project-vote-count">
            {count}
          </bdi>
        </button>
        {builder && (
          <Link href={`/projects/${slug}/edit`} className={cn(btn, "border-border-strong text-fg-muted hover:border-border-accent hover:text-fg")} data-testid="project-edit">
            <PixelIcon glyph="edit" className="h-4 w-auto" />
            {t("edit")}
          </Link>
        )}
        {!reporting && (
          <button
            type="button"
            onClick={() => {
              setReporting(true);
              setReportMsg(null);
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-fg-subtle underline-offset-4 hover:text-fg hover:underline"
            data-testid="project-report-open"
          >
            <PixelIcon glyph="flag" className="h-4 w-auto" />
            {tt("report")}
          </button>
        )}
      </div>

      {reporting && (
        <div role="group" aria-label={tt("reportTitle")} className="grid gap-3 rounded-xl border border-brand-purple bg-bg-raised p-4 sm:max-w-xl" data-testid="project-report-box">
          <p className="text-lg font-bold text-fg">{tt("reportTitle")}</p>
          <p className={hintClass}>{tt("reportIntro")}</p>
          <div className="grid gap-2" role="radiogroup" aria-label={tt("reportTitle")}>
            {REPORT_KINDS.map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border-strong px-3 text-fg-muted has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/25 has-[:checked]:text-fg">
                <input type="radio" name="report-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-brand-purple" data-testid={`project-report-kind-${k}`} />
                {tt(`reportKinds.${k}`)}
              </label>
            ))}
          </div>
          <label className="grid gap-1.5 text-sm font-medium text-fg-muted">
            {tt("reportNote")}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={300} placeholder={tt("reportNotePlaceholder")} className={cn(inputClass, "h-auto py-2")} data-testid="project-report-text" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={sendReport} className="btn btn-primary h-11 flex-1 px-4 text-sm" data-testid="project-report-send">
              {tt("reportSubmit")}
            </button>
            <button type="button" onClick={() => setReporting(false)} className="btn btn-ghost h-11 px-4 text-sm">
              {tt("reportCancel")}
            </button>
          </div>
        </div>
      )}
      {reportMsg && (
        <p role="status" className={cn("text-sm", reportMsg.ok ? "text-fg-muted" : "text-destructive")} data-testid="project-report-msg">
          {reportMsg.text}
        </p>
      )}
      {builder && (
        <ActionForm action={hideProject} confirmText={t("hideConfirm")} className="grid">
          <input type="hidden" name="id" value={id} />
          <button type="submit" className="min-h-11 w-fit text-start text-sm text-fg-subtle underline-offset-4 hover:text-destructive hover:underline" data-testid="project-hide">
            {t("hide")}
          </button>
        </ActionForm>
      )}
    </div>
  );
}
