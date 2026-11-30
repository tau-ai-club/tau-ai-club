"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { StatusIcon } from "./icons";
import { STATUSES, type TaskStatus } from "./types";

/**
 * Changing a task's status without dragging (DECISIONS 30.11: easy on a phone). A button with the
 * current status opens the three choices: a small menu under the button from 640px up, a bottom
 * sheet with large rows on a phone. Keyboard: the current choice gets focus, arrows move, Enter
 * picks, Escape (or Tab, or a tap outside) closes and gives focus back to the button.
 */
export function StatusMenu({ status, taskTitle, onPick, disabled }: { status: TaskStatus; taskTitle: string; onPick: (s: TaskStatus) => void; disabled?: boolean }) {
  const t = useTranslations("foundersBoard");
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      items[next]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      items[e.key === "Home" ? 0 : items.length - 1]?.focus();
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t("statusButton", { status: t(`status_${status}`), title: taskTitle })}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "relative z-10 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border-strong px-2.5 text-[0.8125rem] font-semibold text-fg transition-colors hover:border-brand-purple disabled:opacity-60",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple",
          open && "border-brand-purple outline-2 outline-offset-2 outline-brand-purple",
        )}
        data-testid="status-button"
      >
        <StatusIcon status={status} className="size-3.5" />
        {t(`status_${status}`)}
        <svg aria-hidden viewBox="0 0 10 10" className="size-2.5 text-fg-subtle" fill="currentColor">
          <path d="M1 3h8L5 8z" />
        </svg>
      </button>
      {open ? (
        <>
          {/* The phone's scrim; from 640px up the menu is a small popover with no scrim. */}
          <div aria-hidden className="fixed inset-0 z-40 bg-bg-deep/75 sm:hidden" onClick={() => close()} />
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={t("moveTo")}
            onKeyDown={onKeyDown}
            data-testid="status-menu"
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 grid gap-2 rounded-t-2xl border-t border-border-accent bg-bg-raised px-4 pt-3 pb-6",
              "sm:absolute sm:inset-x-auto sm:end-3 sm:top-[calc(100%-0.5rem)] sm:bottom-auto sm:w-60 sm:gap-0.5 sm:rounded-lg sm:border sm:p-1.5 sm:shadow-[0_18px_40px_-12px_rgb(0_0_0/0.7)]",
            )}
          >
            <span aria-hidden className="mx-auto mb-1 h-1 w-10 rounded bg-border-strong sm:hidden" />
            <p className="px-1 text-base font-semibold break-words text-fg sm:hidden">{taskTitle}</p>
            <p className="px-1 pb-1 text-[0.8125rem] text-fg-subtle sm:px-2 sm:pt-1 sm:text-xs">{t("moveTo")}</p>
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={s === status}
                onClick={() => {
                  if (s !== status) onPick(s);
                  close();
                }}
                className={cn(
                  "flex min-h-13 w-full items-center gap-3 rounded-md border border-border px-3 text-start text-base text-fg sm:min-h-11 sm:border-transparent sm:px-2.5 sm:text-[0.9375rem]",
                  "hover:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-purple",
                  s === status && "border-brand-purple bg-surface sm:border-transparent",
                )}
              >
                <StatusIcon status={s} />
                {t(`status_${s}`)}
                {s === status ? <span className="ms-auto text-[0.8125rem] text-brand-purple-soft">{t("current")}</span> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
