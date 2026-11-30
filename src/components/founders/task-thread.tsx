"use client";

import { useActionState, useRef } from "react";
import { useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { MetaGlyph } from "./icons";
import { whenLabel } from "./logic";
import { OwnerSquare } from "./task-bits";
import type { ActionResult, Founder, TaskChange, TaskComment } from "./types";

/**
 * An opened task's comments and history (mock: notes/founders-tasks-30-11, task-he-*.png).
 * `commentAction` (the builder's) gets FormData with `task_id` and `body`; it answers
 * `{ error }` or nothing, and the page re-renders with the new comment. Comment bodies are
 * plain text (no HTML), shown with their line breaks.
 */
export function TaskThread({
  taskId,
  comments,
  changes,
  founders,
  locale,
  commentAction,
}: {
  taskId: string;
  comments: readonly TaskComment[];
  changes: readonly TaskChange[];
  founders: readonly Founder[];
  locale: Locale;
  commentAction: (prev: ActionResult, data: FormData) => Promise<ActionResult>;
}) {
  const t = useTranslations("founders");
  const form = useRef<HTMLFormElement>(null);
  const [state, action, sending] = useActionState(async (prev: ActionResult, data: FormData) => {
    const r = await commentAction(prev, data);
    if (!r || !r.error) form.current?.reset();
    return r;
  }, undefined);
  const byName = (name: string): Founder => founders.find((f) => f.name === name) ?? { id: name, name };

  return (
    <section aria-labelledby="thread-h" className="grid gap-5 rounded-lg border border-border-strong bg-bg-raised p-5 shadow-[var(--highlight-top)] sm:p-6" data-testid="task-thread">
      <h2 id="thread-h" className="m-0 flex items-center gap-2 text-lg text-fg">
        <MetaGlyph icon="comment" className="size-4 text-fg-muted" />
        {t("commentsTitle")}
        <span className="font-mono text-[0.8125rem] font-normal text-fg-subtle">{comments.length}</span>
      </h2>

      {comments.length === 0 ? (
        <p className="m-0 text-sm text-fg-subtle">{t("noComments")}</p>
      ) : (
        <ol className="m-0 grid list-none gap-4 p-0">
          {comments.map((c) => (
            <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
              <OwnerSquare founder={byName(c.by_name)} />
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 text-sm">
                  <b className="text-fg">{c.by_name}</b>
                  <time dateTime={c.at} className="text-xs text-fg-faint">
                    {whenLabel(c.at, locale)}
                  </time>
                </div>
                <p className="m-0 mt-1 leading-relaxed whitespace-pre-line text-fg-muted [overflow-wrap:anywhere]">{c.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      <form ref={form} action={action} className="grid gap-2 border-t border-border pt-4">
        <input type="hidden" name="task_id" value={taskId} />
        <label htmlFor="new-comment" className="text-sm font-semibold text-fg">
          {t("newComment")}
        </label>
        <textarea
          id="new-comment"
          name="body"
          required
          maxLength={4000}
          rows={3}
          placeholder={t("commentPlaceholder")}
          className="min-h-22 w-full resize-y rounded-md border border-border-strong bg-bg px-3 py-2 text-base text-fg placeholder:text-fg-faint focus-visible:border-brand-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
        />
        {state && state.error ? (
          <p role="alert" className="m-0 text-sm text-destructive">
            {t(state.error as "errorSave")}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[0.8125rem] text-fg-subtle">{t("onlyFounders")}</span>
          <button type="submit" disabled={sending} className="btn btn-ghost h-10 px-4">
            {t("send")}
          </button>
        </div>
      </form>

      {changes.length ? (
        <details className="group border-t border-border pt-3.5">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple">
            {t("history")}
            <span className="font-mono text-[0.8125rem] font-normal text-fg-subtle">
              <span aria-hidden className="inline-block transition-transform group-open:rotate-180">▾</span> {changes.length}
            </span>
          </summary>
          <ul className="m-0 mt-3 grid list-none gap-2 p-0 text-[0.8125rem] text-fg-subtle">
            {changes.map((c, i) => (
              <li key={i} className={cn("flex justify-between gap-3")}>
                <span>
                  {c.kind === "status" && c.to ? t("change_status", { status: t(`status_${c.to}`) }) : t(`change_${c.kind}`)} · {c.by_name}
                </span>
                <time dateTime={c.at} className="shrink-0">
                  {whenLabel(c.at, locale)}
                </time>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
