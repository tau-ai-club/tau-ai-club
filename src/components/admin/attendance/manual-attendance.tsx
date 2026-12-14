"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { hintClass, inputClass, smallBtn } from "@/components/admin/styles";
import { AttendanceMark } from "./attendance-mark";
import { resetManualAttendance, setManualAttendance, type ManualChoice } from "@/app/[locale]/admin/events/attendance-actions";

export type ManualRow = { id: string; name: string; status: ManualChoice | "registered"; manual: boolean };
type Filter = "all" | ManualChoice;

const MARK = { came: "checked_in", missed: "no_show", none: "none" } as const;

/**
 * "Edit by hand" for one session (DECISIONS 14.12, option B): a list of every member with a three-way
 * switch (came / didn't come / not registered), a search (how someone the file missed is added) and
 * filters. Each change is saved at once. A manual mark stays when the Luma file is uploaded again;
 * "return to the file's value" takes it away. Only the attendance editor gets this (the server checks).
 */
export function ManualAttendance({ eventId, dateLabel, initial }: { eventId: string; dateLabel: string; initial: ManualRow[] }) {
  const t = useTranslations("attendance");
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const came = rows.filter((r) => r.status === "came").length;
  const manualCount = rows.filter((r) => r.manual).length;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => (!needle || r.name.toLowerCase().includes(needle)) && (filter === "all" || r.status === filter));
  }, [rows, q, filter]);

  const apply = (id: string, run: () => ReturnType<typeof setManualAttendance>) => {
    setFailed(false);
    start(async () => {
      const res = await run();
      if (!res.ok) return setFailed(true);
      setRows((all) => all.map((r) => (r.id === id ? { ...r, status: res.status, manual: res.manual } : r)));
    });
  };

  const options: { choice: ManualChoice; label: string }[] = [
    { choice: "came", label: t("manualSetCame") },
    { choice: "missed", label: t("manualSetMissed") },
    { choice: "none", label: t("manualSetNone") },
  ];
  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("manualFilterAll") },
    { key: "came", label: t("manualFilterCame") },
    { key: "missed", label: t("manualFilterMissed") },
    { key: "none", label: t("manualFilterNone") },
  ];

  return (
    <div className="grid gap-3" data-testid="manual-attendance" data-event-id={eventId}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={cn(smallBtn, "w-fit", open && "border-brand-purple bg-brand-purple/25")}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          data-testid="manual-toggle"
        >
          <Pencil aria-hidden />
          {open ? t("manualClose") : t("manualEdit")}
        </button>
        {manualCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-purple-soft px-1.5 text-xs text-brand-purple-softer" data-testid="manual-count">
            <AttendanceMark status="checked_in" manual className="size-2" />
            {t("manualCount", { n: manualCount })}
          </span>
        )}
      </div>

      {open && (
        <div className="grid gap-3 border-t border-border pt-3" data-testid="manual-panel">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <b className="text-fg">{t("manualTitle", { date: dateLabel })}</b>
            <span className={hintClass}>{t("manualCame", { n: came })}</span>
          </p>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("manualSearch")}
            aria-label={t("manualSearch")}
            className={inputClass}
            data-testid="manual-search"
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("manualFilters")}>
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-sm text-fg-muted",
                  filter === f.key ? "border-brand-purple bg-brand-purple/30 text-fg" : "border-border-accent",
                )}
                data-testid={`manual-filter-${f.key}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {failed && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="manual-failed">
              {t("manualFailed")}
            </p>
          )}
          <ul className="grid" data-testid="manual-list" data-copy="data">
            {shown.length === 0 && <li className={hintClass}>{t("manualNone")}</li>}
            {shown.map((r) => (
              <li key={r.id} className="grid gap-2 border-b border-border py-2.5 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-testid="manual-row" data-member={r.id} data-status={r.status}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <b className="min-w-0 truncate font-medium text-fg">{r.name}</b>
                  {r.status === "registered" && <span className="text-xs text-fg-subtle">{t("status_registered")}</span>}
                  {r.manual && (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-purple-soft px-1.5 text-[0.6875rem] text-brand-purple-softer">
                        <AttendanceMark status="checked_in" manual className="size-2" />
                        {t("manualTag")}
                      </span>
                      <button
                        type="button"
                        className="rounded px-1 text-xs text-fg-subtle underline underline-offset-4 hover:text-fg"
                        onClick={() => apply(r.id, () => resetManualAttendance(eventId, r.id))}
                        disabled={pending}
                        data-testid="manual-reset"
                      >
                        {t("manualReturn")}
                      </button>
                    </>
                  )}
                </div>
                <div role="group" aria-label={r.name} className="inline-flex w-full overflow-hidden rounded-md border border-border-accent sm:w-auto">
                  {options.map((o) => (
                    <button
                      key={o.choice}
                      type="button"
                      aria-pressed={r.status === o.choice}
                      disabled={pending}
                      onClick={() => r.status !== o.choice && apply(r.id, () => setManualAttendance(eventId, r.id, o.choice))}
                      className={cn(
                        "inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 border-s border-border-accent px-2.5 text-xs whitespace-nowrap text-fg-muted first:border-s-0 sm:flex-none",
                        r.status === o.choice && "bg-brand-purple/40 text-fg",
                      )}
                      data-testid={`manual-set-${o.choice}`}
                    >
                      <AttendanceMark status={MARK[o.choice]} className="size-2" />
                      {o.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
