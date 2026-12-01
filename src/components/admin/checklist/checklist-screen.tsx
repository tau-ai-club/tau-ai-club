"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { canMarkDone, type AutoKey, type EditScope, type EditStep, type Mark, type Phase, type StepView } from "@/lib/admin/checklist-rules";
import type { ChecklistResult } from "@/app/[locale]/admin/checklist/actions";
import type { GuideItem } from "@/lib/admin/guide";
import { inputClass } from "@/components/admin/styles";
import { OwnerSquare } from "@/components/founders/owner-bits";
import { GuideHint } from "@/components/admin/guide/guide-hint";
import { StepSquare, STATE_KEY } from "./step-square";
import { cn } from "@/lib/utils";

export type ScreenStep = StepView & {
  /** Changed for this session only (the "רק במפגש הזה" tag). */
  onlyHere: boolean;
  /** How it ticks: "בודק לבד · 31 נרשמו" or "סימון ידני". */
  meta: string;
  /** Where it stands, in words: "בוצע 30.11", "עד 03.12", "יום אחרי", "באיחור · עד 03.12", "לא נדרש · נועה". */
  status: string;
};
export type PersonOption = { id: string; name: string };

type Row = {
  key: string;
  id: string | null;
  template_id: string | null;
  phase: Phase;
  title_he: string;
  title_en: string;
  owner_id: string | null;
  autoKey: AutoKey | null;
  meta: string;
  /** As it was when editing started; null for a new step. */
  orig: { title: string; owner_id: string | null; phase: Phase; index: number } | null;
};

type Props = {
  eventId: string;
  /** "Zero to Hero 3 (03.12)", for the save dialog. */
  sessionName: string;
  steps: ScreenStep[];
  people: PersonOption[];
  locale: "he" | "en";
  /** Founders tick and edit; the site owner reads only (no buttons at all). */
  founder: boolean;
  /** The session has its own rows (an undo of a one-off save goes back to the default only if it had none). */
  own: boolean;
  /** Its list differs from the default (badge "שונה למפגש הזה" and "חזרה לברירת המחדל"). */
  changed: boolean;
  picker: React.ReactNode;
  guide: GuideItem | null;
  markStep: (eventId: string, step: { id: string | null; templateId: string | null }, mark: Mark | null) => Promise<ChecklistResult>;
  saveSteps: (eventId: string, list: EditStep[], scope: EditScope) => Promise<ChecklistResult>;
  resetSession: (eventId: string) => Promise<ChecklistResult>;
  finishGuide: (item: string) => Promise<{ ok: boolean }>;
};

let seq = 0;
const PHASES: Phase[] = ["before", "after"];

/**
 * One session's checklist (DECISIONS 01.12; approved mocks founders-guide-01-12/checklist): view,
 * edit, the "where to save?" choice (nothing preselected) and the undo toast. The site owner sees
 * the same page with no controls. Every write is a founders-only server action; the RPCs check again.
 */
export function ChecklistScreen(p: Props) {
  const t = useTranslations("checklist");
  const uid = useId();
  const field = p.locale === "he" ? "title_he" : "title_en";
  const title = (s: { title_he: string | null; title_en: string | null }) => (p.locale === "he" ? s.title_he || s.title_en : s.title_en || s.title_he) ?? "";
  const nameOf = useMemo(() => new Map(p.people.map((x) => [x.id, x.name])), [p.people]);
  const [editing, setEditing] = useState(p.founder && (p.guide === "checklist" || p.guide === "owners"));
  const [rows, setRows] = useState<Row[]>(() => toRows(p.steps));
  const [scope, setScope] = useState<EditScope | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo: (() => void) | null } | null>(null);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  function toRows(steps: ScreenStep[]): Row[] {
    return steps.map((s, i) => ({
      key: s.id ?? s.templateId ?? `s${i}`,
      // While the session follows the default, its steps are named by their template ids (the RPC maps them).
      id: s.id ?? s.templateId,
      template_id: s.templateId,
      phase: s.phase,
      title_he: s.title_he ?? "",
      title_en: s.title_en ?? "",
      owner_id: s.ownerId,
      autoKey: s.autoKey,
      meta: s.meta,
      orig: { title: title(s), owner_id: s.ownerId, phase: s.phase, index: i },
    }));
  }

  // ---- edit helpers
  const update = (key: string, patch: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((l) => l.filter((r) => r.key !== key));
  const add = () =>
    setRows((l) => [...l, { key: `new-${++seq}`, id: null, template_id: null, phase: "before", title_he: "", title_en: "", owner_id: null, autoKey: null, meta: t("manualNew"), orig: null }]);
  const move = (key: string, dir: -1 | 1) =>
    setRows((l) => {
      const r = l.find((x) => x.key === key);
      if (!r) return l;
      const same = l.filter((x) => x.phase === r.phase);
      const other = same[same.indexOf(r) + dir];
      if (!other) return l;
      return l.map((x) => (x === r ? other : x === other ? r : x));
    });
  const ordered = PHASES.flatMap((ph) => rows.filter((r) => r.phase === ph));

  // ---- what changed (the bar's count and the dialog's list)
  const changes = useMemo(() => {
    const out: { kind: "added" | "changed" | "removed" | "order"; text: string }[] = [];
    const who = (id: string | null) => (id ? (nameOf.get(id) ?? t("someone")) : t("noOwner"));
    for (const r of ordered) {
      const name = r[field].trim() || t("stepPlaceholder");
      if (!r.orig) {
        out.push({ kind: "added", text: r.owner_id ? `${name} · ${who(r.owner_id)}` : name });
        continue;
      }
      const bits: string[] = [];
      if (r[field].trim() !== r.orig.title) bits.push(`${r.orig.title} ← ${name}`);
      if (r.owner_id !== r.orig.owner_id) bits.push(`${who(r.orig.owner_id)} ← ${who(r.owner_id)}`);
      if (r.phase !== r.orig.phase) bits.push(t(r.phase === "after" ? "movedAfter" : "movedBefore"));
      if (bits.length) out.push({ kind: "changed", text: `${name} · ${bits.join(" · ")}` });
    }
    for (const s of p.steps) if (!rows.some((r) => r.orig?.index === p.steps.indexOf(s))) out.push({ kind: "removed", text: title(s) });
    const kept = ordered.filter((r) => r.orig).map((r) => r.orig!.index);
    if (kept.some((v, i) => i > 0 && v < kept[i - 1])) out.push({ kind: "order", text: t("orderChanged") });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, p.steps, field, nameOf]);

  const tagOf = (r: Row) => {
    if (!r.orig) return t("tagNew");
    if (r.owner_id !== r.orig.owner_id) return t("tagOwner");
    if (r[field].trim() !== r.orig.title) return t("tagName");
    if (r.phase !== r.orig.phase) return t(r.phase === "after" ? "movedAfter" : "movedBefore");
    return null;
  };

  // ---- actions
  const tick = (s: ScreenStep, mark: Mark | null) =>
    start(async () => {
      setBusy(s.id ?? s.templateId);
      const res = await p.markStep(p.eventId, { id: s.id, templateId: s.templateId }, mark);
      setError(res.ok ? null : res.message);
      setBusy(null);
    });

  const cancelEdit = () => {
    setRows(toRows(p.steps));
    setEditing(false);
    setError(null);
  };

  const openSave = () => {
    setScope(null);
    dialog.current?.showModal();
  };

  const save = () =>
    start(async () => {
      if (!scope) return;
      const list: EditStep[] = ordered.map((r) => {
        const text = r[field].trim();
        // A new step: the same text in both languages until someone writes the other one.
        return { id: r.id, template_id: r.template_id, phase: r.phase, title_he: r.orig ? r.title_he : text, title_en: r.orig ? r.title_en : text, owner_id: r.owner_id, [field]: text };
      });
      const before = p.steps;
      const wasOwn = p.own;
      const res = await p.saveSteps(p.eventId, list, scope);
      if (!res.ok) {
        setError(res.message);
        dialog.current?.close();
        return;
      }
      dialog.current?.close();
      setEditing(false);
      setError(null);
      if (scope === "event") {
        const removedAny = before.some((_, i) => !rows.some((r) => r.orig?.index === i));
        // Undo: back to the default if it followed it; else the list as it was (when nothing was removed, so no tick is lost).
        const undo = !wasOwn
          ? () =>
              start(async () => {
                await p.resetSession(p.eventId);
                setToast(null);
              })
          : !removedAny
            ? () =>
                start(async () => {
                  await p.saveSteps(
                    p.eventId,
                    before.map((s) => ({ id: s.id ?? s.templateId, phase: s.phase, title_he: s.title_he ?? "", title_en: s.title_en ?? "", owner_id: s.ownerId })),
                    "event",
                  );
                  setToast(null);
                })
            : null;
        setToast({ text: t("toastEvent"), undo });
      } else {
        setToast({ text: t("toastDefault"), undo: null });
      }
    });

  const reset = () =>
    start(async () => {
      if (!window.confirm(t("resetConfirm"))) return;
      const res = await p.resetSession(p.eventId);
      setError(res.ok ? null : res.message);
    });

  // Keep the edit rows in step with the server after a save or a reset (new ids, the default list).
  const [seen, setSeen] = useState(p.steps);
  if (seen !== p.steps) {
    setSeen(p.steps);
    if (!editing) setRows(toRows(p.steps));
  }

  // ---- guide pins (step 2: go over the list; step 3: an owner for every step)
  const pin = (n: number, text: string) => (
    <span className="inline-flex items-center gap-1.5 text-xs text-brand-purple-soft" data-testid="guide-pin">
      <span className="inline-grid size-5 place-items-center rounded-full bg-brand-purple text-[0.6875rem] font-bold text-on-purple">{n}</span>
      {text}
    </span>
  );
  const hints = p.guide === "checklist" || p.guide === "owners";
  const firstNew = ordered.findIndex((r) => !r.orig);
  const pinFor = (r: Row, i: number) => {
    if (!hints) return null;
    if (p.guide === "owners") return r.owner_id ? null : pin(1, t("pinOwner"));
    if (i === 0) return pin(1, t("pin1"));
    if (i === Math.min(2, ordered.length - 1) && i !== 0) return pin(2, t("pin2"));
    if (i === firstNew) return pin(3, t("pin3"));
    if (i === ordered.length - 1) return pin(4, t("pin4"));
    return null;
  };

  const headerAction =
    p.founder && !editing ? (
      <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost h-11 px-4" data-testid="edit-steps">
        {t("editList")}
      </button>
    ) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5" data-testid="session-checklist" data-mode={editing ? "edit" : "view"}>
      {p.guide && p.founder && <GuideHint item={p.guide} finish={p.finishGuide} />}

      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="grid min-w-0 max-w-[60ch] gap-2">
          <h1 className="m-0 text-[clamp(1.625rem,5vw,2.125rem)] leading-[1.15] font-extrabold text-fg">{t("sessionTitle")}</h1>
          <p className="m-0 text-fg-muted">{t(editing ? "leadEdit" : "leadView")}</p>
          {!p.founder && (
            <span className="w-fit rounded-full border border-border-strong px-3 py-1 text-sm text-fg-muted" data-testid="read-only">
              {t("readOnly")}
            </span>
          )}
        </div>
        {headerAction}
      </header>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {p.picker}
        <span className={cn("rounded-md border px-2 py-0.5 text-xs", p.changed ? "border-brand-purple/60 text-brand-purple-soft" : "border-border-strong text-fg-muted")} data-testid="list-badge">
          {t(p.changed ? "badgeOwn" : "badgeDefault")}
        </span>
        {p.changed && p.founder && !editing && (
          <button type="button" onClick={reset} disabled={pending} className="min-h-11 text-sm text-brand-purple-soft underline-offset-4 hover:underline" data-testid="reset-steps">
            {t("resetList")}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}

      {!editing ? (
        // ---- view
        PHASES.map((ph) => {
          const list = p.steps.filter((s) => s.phase === ph);
          return (
            <section key={ph} aria-labelledby={`${uid}-${ph}`} className="grid gap-3">
              <h2 id={`${uid}-${ph}`} className="m-0 text-sm font-semibold text-fg-muted">
                {t(ph === "before" ? "beforeSession" : "afterSession")}
              </h2>
              {list.length === 0 ? (
                <p className="m-0 text-sm text-fg-subtle">{t("noStepsPhase")}</p>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {list.map((s) => {
                    const k = s.id ?? s.templateId ?? "";
                    const manual = canMarkDone(s);
                    const label = `${title(s)}: ${t(STATE_KEY[s.state])}`;
                    const owner = s.ownerId ? (nameOf.get(s.ownerId) ?? t("someone")) : null;
                    return (
                      <li
                        key={k}
                        className={cn("flex items-center gap-4 rounded-lg border bg-bg-raised p-4 sm:px-5", s.state === "late" ? "border-destructive/70" : "border-brand-purple/40")}
                        data-testid="step"
                        data-state={s.state}
                        data-auto={s.auto || undefined}
                      >
                        {p.founder && manual && s.state !== "not_needed" ? (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={s.state === "done"}
                            aria-label={t(s.state === "done" ? "untick" : "tick", { name: title(s) })}
                            disabled={busy === k}
                            onClick={() => tick(s, s.state === "done" ? null : "done")}
                            className="inline-grid size-11 shrink-0 place-items-center rounded-md hover:bg-surface-hover"
                            data-testid="tick"
                          >
                            <StepSquare state={s.state} phase={s.phase} className="size-7 border-2 border-brand-purple" />
                          </button>
                        ) : (
                          <span className="inline-grid size-11 shrink-0 place-items-center">
                            <StepSquare state={s.state} phase={s.phase} label={label} className="size-7" />
                          </span>
                        )}
                        <div className="grid min-w-0 flex-1 gap-1">
                          <p className="m-0 flex flex-wrap items-center gap-2 font-bold text-fg">
                            {title(s)}
                            {s.onlyHere && (
                              <span className="rounded-md border border-brand-purple/60 px-1.5 text-xs font-normal text-brand-purple-soft" data-testid="only-here">
                                {t("onlyHere")}
                              </span>
                            )}
                          </p>
                          <p className="m-0 flex flex-wrap gap-x-4 text-sm text-fg-subtle">
                            <span>{s.meta}</span>
                            <span className={cn(s.state === "late" && "font-semibold text-destructive")}>{s.status}</span>
                          </p>
                          {p.founder && s.state !== "done" && (
                            <button
                              type="button"
                              disabled={busy === k}
                              onClick={() => tick(s, s.state === "not_needed" ? null : "not_needed")}
                              className="w-fit text-xs text-fg-muted underline-offset-4 hover:text-fg hover:underline"
                              data-testid={s.state === "not_needed" ? "mark-clear" : "mark-not-needed"}
                            >
                              {t(s.state === "not_needed" ? "undoNotNeeded" : "markNotNeeded")}
                            </button>
                          )}
                        </div>
                        <span className="flex shrink-0 items-center gap-2 text-sm text-fg-muted">
                          {owner && s.ownerId ? (
                            <>
                              <OwnerSquare founder={{ id: s.ownerId, name: owner }} />
                              <span className="hidden sm:inline">{owner}</span>
                            </>
                          ) : (
                            <span className="text-fg-subtle">{t("noOwner")}</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })
      ) : (
        // ---- edit
        <div className="grid gap-5" data-testid="step-editor">
          {PHASES.map((ph) => {
            const list = ordered.filter((r) => r.phase === ph);
            return (
              <section key={ph} className="grid gap-3" data-testid={`edit-${ph}`}>
                <h2 className="m-0 text-sm font-semibold text-fg-muted">{t(ph === "before" ? "beforeSession" : "afterSession")}</h2>
                {list.length === 0 && <p className="m-0 text-sm text-fg-subtle">{t("noStepsPhase")}</p>}
                {list.map((r, j) => {
                  const i = ordered.indexOf(r);
                  const tag = tagOf(r);
                  const name = r[field] || t("stepPlaceholder");
                  return (
                    <div
                      key={r.key}
                      className={cn(
                        "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-lg bg-bg-raised p-3 sm:p-4",
                        !r.orig ? "border border-dashed border-brand-purple" : tag ? "border border-brand-purple" : "border border-brand-purple/40",
                      )}
                      data-testid="edit-step"
                    >
                      <div className="row-span-2 grid content-start gap-1.5">
                        <button type="button" onClick={() => move(r.key, -1)} disabled={j === 0} aria-label={t("moveUp", { name })} className="inline-grid size-10 place-items-center rounded-md border border-border-strong text-fg-muted hover:text-fg disabled:opacity-30">
                          <ChevronUp aria-hidden className="size-4" />
                        </button>
                        <button type="button" onClick={() => move(r.key, 1)} disabled={j === list.length - 1} aria-label={t("moveDown", { name })} className="inline-grid size-10 place-items-center rounded-md border border-border-strong text-fg-muted hover:text-fg disabled:opacity-30">
                          <ChevronDown aria-hidden className="size-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]">
                        <label className="sr-only" htmlFor={`${uid}-n-${r.key}`}>
                          {t("stepName", { n: i + 1 })}
                        </label>
                        <input
                          id={`${uid}-n-${r.key}`}
                          value={r[field]}
                          onChange={(e) => update(r.key, { [field]: e.target.value })}
                          maxLength={120}
                          placeholder={t("stepPlaceholder")}
                          className={cn(inputClass, "h-11 w-full")}
                        />
                        <div className="grid grid-cols-2 gap-2 md:contents">
                          <select aria-label={t("ownerOf", { name })} value={r.owner_id ?? ""} onChange={(e) => update(r.key, { owner_id: e.target.value || null })} className={cn(inputClass, "h-11 w-full px-2")}>
                            <option value="">{t("noOwner")}</option>
                            {p.people.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                              </option>
                            ))}
                          </select>
                          <select aria-label={t("phaseOf", { name })} value={r.phase} onChange={(e) => update(r.key, { phase: e.target.value as Phase })} className={cn(inputClass, "h-11 w-full px-2")}>
                            <option value="before">{t("before")}</option>
                            <option value="after">{t("after")}</option>
                          </select>
                        </div>
                        <button type="button" onClick={() => remove(r.key)} className="btn btn-ghost h-11 w-fit px-3 text-sm" aria-label={t("removeStep", { name })} data-testid="remove-step">
                          {t("remove")}
                        </button>
                      </div>
                      <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-subtle">
                        <span>{r.meta}</span>
                        {tag && <span className="rounded-md border border-brand-purple/60 px-1.5 text-xs text-brand-purple-soft">{tag}</span>}
                        {pinFor(r, i)}
                      </p>
                    </div>
                  );
                })}
              </section>
            );
          })}
          <button type="button" onClick={add} className="flex min-h-12 items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong text-brand-purple-soft hover:border-brand-purple" data-testid="add-step">
            <Plus aria-hidden className="size-4" />
            {t("addStep")}
          </button>
          <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-purple/60 bg-bg-raised p-3 shadow-lg sm:p-4">
            <span className="text-sm text-fg-muted" aria-live="polite">
              {t("changeCount", { n: changes.length })}
            </span>
            <span className="flex gap-2">
              <button type="button" onClick={cancelEdit} className="btn btn-ghost h-11 px-4">
                {t("cancel")}
              </button>
              <button type="button" onClick={openSave} disabled={changes.length === 0 || pending} className="btn btn-primary h-11 px-4 disabled:cursor-not-allowed disabled:opacity-50" data-testid="save-steps">
                {t("saveEllipsis")}
              </button>
            </span>
          </div>
        </div>
      )}

      {/* "Where to save the changes?" A dialog on the computer, a bottom sheet on the phone. Nothing preselected. */}
      <dialog
        ref={dialog}
        aria-labelledby={`${uid}-dlg`}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-brand-purple/60 bg-bg-raised p-0 text-fg backdrop:bg-bg-deep/75 sm:m-auto sm:max-w-xl sm:rounded-2xl"
        data-testid="save-dialog"
      >
        <div className="grid gap-4 p-5 sm:p-7">
          <h2 id={`${uid}-dlg`} className="m-0 text-xl font-bold text-fg">
            {t("dialogTitle")}
          </h2>
          <ul className="m-0 grid list-none gap-1.5 rounded-lg border border-border-strong bg-bg-deep p-4 text-sm text-fg-muted" data-testid="change-list">
            {changes.map((c, i) => (
              <li key={i}>
                {t(`change.${c.kind}`)}: <span className="text-fg">{c.text}</span>
              </li>
            ))}
          </ul>
          <fieldset className="m-0 grid gap-3 border-0 p-0">
            <legend className="sr-only">{t("dialogTitle")}</legend>
            {(["event", "default"] as const).map((v) => (
              <label key={v} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border bg-bg-deep p-4", scope === v ? "border-brand-purple" : "border-border-strong")}>
                <input type="radio" name={`${uid}-scope`} checked={scope === v} onChange={() => setScope(v)} className="mt-1 size-4 accent-brand-purple" data-testid={`scope-${v}`} />
                <span className="grid gap-1">
                  <span className="font-bold text-fg">{t(v === "event" ? "scopeEvent" : "scopeDefault")}</span>
                  <span className="text-sm text-fg-muted">{v === "event" ? t("scopeEventHint", { name: p.sessionName }) : t("scopeDefaultHint")}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="btn btn-ghost h-11 px-4">
              {t("backToEdit")}
            </button>
            <button type="button" onClick={save} disabled={!scope || pending} className="btn btn-primary h-11 px-5 disabled:cursor-not-allowed disabled:opacity-50" data-testid="confirm-save">
              {pending ? t("saving") : t(scope === "event" ? "saveEvent" : scope === "default" ? "saveDefault" : "saveList")}
            </button>
          </div>
          <p className="m-0 text-sm text-fg-subtle">{t("chooseEachTime")}</p>
        </div>
      </dialog>

      {toast && (
        <div role="status" className="sticky bottom-6 z-40 flex w-fit max-w-full flex-wrap justify-self-center items-center gap-3 rounded-lg border border-brand-purple/60 bg-bg-raised px-4 py-3 text-sm text-fg shadow-lg" data-testid="toast">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={toast.undo} className="text-brand-purple-soft underline-offset-4 hover:underline" data-testid="toast-undo">
              {t("undo")}
            </button>
          )}
          <button type="button" onClick={() => setToast(null)} className="text-fg-subtle hover:text-fg" aria-label={t("closeToast")}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
