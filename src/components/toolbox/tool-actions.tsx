"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { ArrowUp, Bookmark, Flag, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { hintClass, inputClass } from "@/components/admin/styles";
import { hideMyTool, reportTool, toggleSave, toggleVote } from "@/app/[locale]/toolbox/actions";
import { REPORT_KINDS, type ReportKind } from "@/lib/toolbox/types";
import { cn } from "@/lib/utils";

type Me = { signedIn: boolean; saved: string[]; voted: string[]; mine: string[] };

/**
 * The item page's member actions, as a row under the title: "שימושי" (one vote each), save to "My
 * tools", edit (the member who added it), and "report" (a small form: a reason from a short list and an
 * optional note). The page is cached HTML for everyone, so this island asks /api/toolbox/me (the
 * caller's own saves, votes and items) after load. A guest sees the vote count and a sign-in link.
 * These are only buttons: every action is checked on the server and in the database.
 */
export function ToolActions({ id, slug, votes }: { id: string; slug: string; votes: number }) {
  const t = useTranslations("toolbox");
  const [me, setMe] = useState<Me | null>(null);
  const [count, setCount] = useState(votes);
  const [voted, setVoted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const [reporting, setReporting] = useState(false);
  const [kind, setKind] = useState<ReportKind | "">("");
  const [note, setNote] = useState("");
  const [reportMsg, setReportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/toolbox/me", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Me>) : null))
      .then((m) => {
        if (!live || !m) return;
        setMe(m);
        setVoted(m.voted.includes(id));
        setSaved(m.saved.includes(id));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);

  const signedIn = me?.signedIn === true;
  const mine = signedIn && me.mine.includes(id);
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 text-[0.9375rem] font-semibold transition-colors duration-150 disabled:opacity-60";

  function vote() {
    const next = !voted;
    setVoted(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    start(async () => {
      const r = await toggleVote(id);
      if (!r.ok) {
        setVoted(!next);
        setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      } else if (typeof r.count === "number") {
        setVoted(r.on);
        setCount(r.count);
      }
    });
  }

  function save() {
    const next = !saved;
    setSaved(next);
    start(async () => {
      const r = await toggleSave(id);
      setSaved(r.ok ? r.on : !next);
    });
  }

  async function sendReport() {
    if (!kind) return setReportMsg({ ok: false, text: t("reportKindRequired") });
    const r = await reportTool(id, kind, note);
    setReportMsg({ ok: r.ok, text: r.message });
    if (r.ok) {
      setReporting(false);
      setKind("");
      setNote("");
    }
  }

  return (
    <div className="grid gap-3" data-testid="tool-actions">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={vote}
          disabled={!signedIn || pending}
          aria-pressed={voted}
          title={t("usefulAria", { n: count })}
          className={cn(btn, voted ? "border-brand-purple bg-brand-purple/30 text-fg" : "border-border-strong text-fg-muted enabled:hover:border-border-accent enabled:hover:text-fg", !signedIn && "opacity-70")}
          data-testid="tool-vote"
        >
          <ArrowUp aria-hidden className="size-4" />
          {t("useful")}
          <bdi className="font-mono text-base" data-testid="tool-vote-count">
            {count}
          </bdi>
        </button>

        {signedIn && (
          <>
            <button
              type="button"
              onClick={save}
              disabled={pending}
              aria-pressed={saved}
              className={cn(btn, saved ? "border-brand-purple bg-brand-purple/20 text-fg" : "border-border-strong text-fg-muted hover:border-border-accent hover:text-fg")}
              data-testid="tool-save"
            >
              <Bookmark aria-hidden className={cn("size-4", saved && "fill-current")} />
              {saved ? t("saved") : t("save")}
            </button>
            {mine && (
              <Link href={`/toolbox/${slug}/edit`} className={cn(btn, "border-border-strong text-fg-muted hover:border-border-accent hover:text-fg")} data-testid="tool-edit">
                <Pencil aria-hidden className="size-4" />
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
                data-testid="tool-report-open"
              >
                <Flag aria-hidden className="size-4" />
                {t("report")}
              </button>
            )}
          </>
        )}
      </div>

      {signedIn && reporting && (
        <div role="group" aria-label={t("reportTitle")} className="grid gap-3 rounded-xl border border-brand-purple bg-bg-raised p-4 sm:max-w-xl" data-testid="tool-report-box">
          <p className="text-lg font-bold text-fg">{t("reportTitle")}</p>
          <p className={hintClass}>{t("reportIntro")}</p>
          <div className="grid gap-2" role="radiogroup" aria-label={t("reportTitle")}>
            {REPORT_KINDS.map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border-strong px-3 text-fg-muted has-[:checked]:border-brand-purple has-[:checked]:bg-brand-purple/25 has-[:checked]:text-fg">
                <input type="radio" name="report-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-brand-purple" data-testid={`tool-report-kind-${k}`} />
                {t(`reportKinds.${k}`)}
              </label>
            ))}
          </div>
          <label className="grid gap-1.5 text-sm font-medium text-fg-muted">
            {t("reportNote")}
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder={t("reportNotePlaceholder")}
              className={cn(inputClass, "h-auto py-2")}
              data-testid="tool-report-text"
            />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={sendReport} className="btn btn-primary h-11 flex-1 px-4 text-sm" data-testid="tool-report-send">
              {t("reportSubmit")}
            </button>
            <button type="button" onClick={() => setReporting(false)} className="btn btn-ghost h-11 px-4 text-sm">
              {t("reportCancel")}
            </button>
          </div>
        </div>
      )}
      {reportMsg && (
        <p role="status" className={cn("text-sm", reportMsg.ok ? "text-fg-muted" : "text-destructive")} data-testid="tool-report-msg">
          {reportMsg.text}
        </p>
      )}
      {mine && (
        <ActionForm action={hideMyTool} confirmText={t("hideMineConfirm")} className="grid">
          <input type="hidden" name="id" value={id} />
          <button type="submit" className="min-h-11 w-fit text-start text-sm text-fg-subtle underline-offset-4 hover:text-destructive hover:underline" data-testid="tool-hide-mine">
            {t("hideMine")}
          </button>
        </ActionForm>
      )}
      {!signedIn && (
        <p className={hintClass} data-testid="tool-login-hint">
          <Link href={{ pathname: "/login", query: { next: `/toolbox/${slug}` } }} className="font-semibold text-brand-purple-soft underline underline-offset-4">
            {t("login")}
          </Link>
          {" · "}
          {t("loginToAct")}
        </p>
      )}
    </div>
  );
}

/** "Your item is added": shown once after publishing (?added=1). Read in the browser so the cached page stays static. */
export function AddedBanner() {
  const t = useTranslations("toolbox");
  const show = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return new URLSearchParams(window.location.search).get("added") === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  if (!show) return null;
  return (
    <p role="status" className="rounded-lg border border-border-accent bg-brand-purple/15 px-4 py-3 text-fg" data-testid="tool-added-banner">
      {t("addedBanner")}
    </p>
  );
}
