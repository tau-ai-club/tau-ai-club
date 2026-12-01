"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { StatusIcon } from "@/components/founders/icons";
import type { FormAction } from "@/components/admin/action-form";
import type { TaskStatus } from "@/components/founders/types";
import { cn } from "@/lib/utils";

export type Tile = { id: string; title: string; status: TaskStatus; late: boolean; when: string };

/**
 * "My tasks" as big tiles (DECISIONS 01.12, idea 4): tap one to mark it done, with an undo note.
 * It goes through the board's own server action (moveTask: founders only, the founder_set_status RPC,
 * logged in the history). The tiles shown are the ones the page opened with, so a done tile stays
 * on screen with its undo until the next visit.
 */
export function MyTiles({ tiles, moveTask }: { tiles: readonly Tile[]; moveTask: FormAction }) {
  const t = useTranslations("manageHome");
  const [shown] = useState(tiles);
  const [done, setDone] = useState<Record<string, TaskStatus>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (id: string, status: TaskStatus, onOk: () => void) =>
    start(async () => {
      const fd = new FormData();
      fd.set("task_id", id);
      fd.set("status", status);
      const res = await moveTask({ ok: false, message: "" }, fd).catch(() => null);
      if (res?.ok) {
        setFailed(null);
        onOk();
      } else setFailed(id);
    });

  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="my-tiles">
      {shown.map((tile) => {
        const was = done[tile.id];
        const isDone = was !== undefined;
        return (
          <li
            key={tile.id}
            className={cn(
              "grid min-h-40 content-start gap-3 rounded-lg border bg-bg-raised p-4 transition-colors",
              isDone ? "border-brand-purple" : tile.late ? "border-destructive/70" : "border-border-strong",
            )}
            data-testid="my-tile"
            data-done={isDone || undefined}
          >
            <button
              type="button"
              disabled={isDone || pending}
              onClick={() => send(tile.id, "done", () => setDone((d) => ({ ...d, [tile.id]: tile.status })))}
              aria-label={t("markDone", { title: tile.title })}
              className="grid justify-items-start gap-3 text-start disabled:cursor-default"
            >
              <StatusIcon status={isDone ? "done" : tile.status} className="size-9" />
              <span className={cn("text-[1.0625rem] leading-snug font-bold text-fg", isDone && "line-through decoration-brand-purple-soft")}>{tile.title}</span>
            </button>
            {isDone ? (
              <p className="m-0 flex flex-wrap items-center gap-x-2 text-sm text-fg-muted" role="status">
                {t("doneNow")} ·
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    send(tile.id, was, () =>
                      setDone((d) => {
                        const next = { ...d };
                        delete next[tile.id];
                        return next;
                      }),
                    )
                  }
                  className="inline-flex min-h-11 items-center font-semibold text-brand-purple-soft underline-offset-4 hover:underline"
                  data-testid="undo"
                >
                  {t("undo")}
                </button>
              </p>
            ) : (
              <p className={cn("m-0 text-sm", tile.late ? "font-semibold text-destructive" : "text-fg-muted")}>{tile.when}</p>
            )}
            {failed === tile.id && (
              <p role="alert" className="m-0 text-sm text-destructive">
                {t("failed")}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
