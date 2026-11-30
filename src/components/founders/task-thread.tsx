"use client";

import { useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { ActionForm } from "@/components/admin/action-form";
import { historyWhat } from "./history";
import { MetaGlyph } from "./icons";
import { whenLabel } from "./logic";
import { OwnerSquare } from "./owner-bits";
import type { CommentRow, FormAction, HistoryRow } from "./types";

/**
 * An opened task's comments and history (mock: notes/founders-tasks-30-11, task-he-*.png).
 * addComment gets `task_id` and `body`; deleteComment gets `comment_id` and `task_id` (shown only
 * on your own comments; the database allows only the author anyway). Bodies are plain text,
 * shown with their line breaks. `readOnly` (the site owner, DECISIONS 01.12) hides the comment
 * form and delete; comments and history stay.
 */
export function TaskThread({
  taskId,
  meId,
  comments,
  history,
  locale,
  addComment,
  deleteComment,
  readOnly = false,
}: {
  /** View only: no comment form, no delete. `addComment` is then not needed. */
  readOnly?: boolean;
  taskId: string;
  meId: string;
  comments: readonly CommentRow[];
  history: readonly HistoryRow[];
  locale: Locale;
  addComment?: FormAction;
  deleteComment?: FormAction;
}) {
  const t = useTranslations("foundersBoard");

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
              <OwnerSquare founder={{ id: c.by_id ?? c.by_name, name: c.by_name, photo: c.by_photo }} />
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 text-sm">
                  <b className="text-fg">{c.by_name}</b>
                  <time dateTime={c.at} className="text-xs text-fg-faint">
                    {whenLabel(c.at, locale)}
                  </time>
                  {!readOnly && deleteComment && c.by_id === meId ? (
                    <ActionForm action={deleteComment} confirmText={t("deleteCommentConfirm")} className="ms-auto">
                      <input type="hidden" name="comment_id" value={c.id} />
                      <input type="hidden" name="task_id" value={taskId} />
                      <button type="submit" className="text-xs text-fg-subtle underline-offset-2 hover:text-destructive hover:underline">
                        {t("deleteComment")}
                      </button>
                    </ActionForm>
                  ) : null}
                </div>
                <p className="m-0 mt-1 leading-relaxed whitespace-pre-line text-fg-muted [overflow-wrap:anywhere]">{c.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {readOnly || !addComment ? null : (
        <ActionForm action={addComment} resetOnSuccess stayOpen className="grid gap-2 border-t border-border pt-4">
          <input type="hidden" name="task_id" value={taskId} />
          <label htmlFor="new-comment" className="text-sm font-semibold text-fg">
            {t("newComment")}
          </label>
          <textarea
            id="new-comment"
            name="body"
            required
            maxLength={2000}
            rows={3}
            placeholder={t("commentPlaceholder")}
            className="min-h-22 w-full resize-y rounded-md border border-border-strong bg-bg px-3 py-2 text-base text-fg placeholder:text-fg-faint focus-visible:border-brand-purple focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[0.8125rem] text-fg-subtle">{t("onlyFounders")}</span>
            <button type="submit" className="btn btn-ghost h-10 px-4">
              {t("send")}
            </button>
          </div>
        </ActionForm>
      )}

      {history.length ? (
        <details className="group border-t border-border pt-3.5">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple">
            {t("history")}
            <span className="font-mono text-[0.8125rem] font-normal text-fg-subtle">
              <span aria-hidden className="inline-block transition-transform group-open:rotate-180">
                ▾
              </span>{" "}
              {history.length}
            </span>
          </summary>
          <ul className="m-0 mt-3 grid list-none gap-2 p-0 text-[0.8125rem] text-fg-subtle">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between gap-3">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {historyWhat(h, t)} · {h.by_name}
                </span>
                <time dateTime={h.at} className="shrink-0">
                  {whenLabel(h.at, locale)}
                </time>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
