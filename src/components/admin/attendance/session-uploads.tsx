import { getLocale, getTranslations } from "next-intl/server";
import { Upload } from "lucide-react";
import type { Locale } from "@/i18n/routing";
import { uploadCounts, type SessionUploads, type getSeasonAttendance } from "@/lib/attendance/data";
import { getNow } from "@/lib/events";
import { getAdminAccess } from "@/lib/auth/viewer";
import { formatShortDate, loc } from "@/lib/event-format";
import { BidiText } from "@/components/events/bidi-text";
import { hintClass, panelClass, panelTitle, smallBtn } from "@/components/admin/styles";
import { cn } from "@/lib/utils";
import { AttendanceImport } from "./attendance-import";
import { AttendanceMark } from "./attendance-mark";
import { ManualAttendance, type ManualRow } from "./manual-attendance";
import { EventLink } from "./event-link";
import { UploadSteps } from "./upload-steps";

/**
 * "Uploads per session" on the admin attendance page (DECISIONS 25.11): for the next session and
 * every past one (newest first), the two Luma uploads, "before: who registered" and "after: who
 * came", with when each was done, and the upload for the one it's waiting for now. The upload
 * is the same import as on the event's page; only its label says which of the two it is.
 */
export async function SessionUploadsList({ sessions, season }: { sessions: SessionUploads[]; season?: Awaited<ReturnType<typeof getSeasonAttendance>> | null }) {
  const [t, locale, access] = await Promise.all([getTranslations("attendance"), getLocale() as Promise<Locale>, getAdminAccess()]);
  const canEdit = access.attendanceEdit; // only the attendance editor uploads (13.12)
  const nowIso = getNow().toISOString();
  const manualRows = (eventId: string): ManualRow[] =>
    (season?.members ?? []).map((m) => {
      const c = season?.cells.get(`${m.id}:${eventId}`);
      return {
        id: m.id,
        name: m.full_name,
        status: c?.status === "checked_in" ? "came" : c?.status === "no_show" ? "missed" : c?.status === "registered" ? "registered" : "none",
        manual: Boolean(season?.manual.has(`${m.id}:${eventId}`)),
      };
    });
  const manualCount = (eventId: string) => (season?.members ?? []).filter((m) => season?.manual.has(`${m.id}:${eventId}`)).length;
  const next = sessions.filter((s) => s.next);
  const past = sessions.filter((s) => s.phase === "after").reverse();
  const shown = [...next, ...past];

  return (
    <section id="uploads" aria-labelledby="uploads-heading" className="grid scroll-mt-24 gap-3" data-testid="attendance-uploads">
      <div className="grid gap-1">
        <h2 id="uploads-heading" className={panelTitle}>
          {t("uploadsTitle")}
        </h2>
        <p className={cn(hintClass, "max-w-[70ch]")}>{t("uploadsBody")}</p>
      </div>
      {shown.length === 0 ? (
        <p className="text-fg-muted">{t("uploadsEmpty")}</p>
      ) : (
        <ul className="grid gap-3">
          {shown.map((s) => (
            <li
              key={s.event.id}
              className={cn(panelClass, "grid gap-3 p-4 sm:p-5", !s.next && "border-border")}
              data-testid="session-uploads"
              data-copy="data"
              data-event={s.event.slug}
              data-phase={s.phase}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <bdi dir="ltr" className="font-mono text-sm text-fg-muted">
                  {formatShortDate(s.event.starts_at, locale)}
                </bdi>
                <EventLink id={s.event.id} className="min-w-0 font-semibold text-fg underline-offset-4 hover:underline">
                  <BidiText text={loc(s.event, "title", locale) ?? s.event.slug} />
                </EventLink>
                {s.next ? (
                  <span className="rounded-full border border-border-accent px-2.5 py-0.5 text-xs text-brand-purple-soft">{t("nextSession")}</span>
                ) : (
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-fg-subtle">{t("sessionPast")}</span>
                )}
              </div>
              <UploadSteps before={s.before} after={s.after} phase={s.phase} endsAt={s.event.ends_at} counts={uploadCounts(s.info)} />
              {/* Only the editor edits (13.12). A session that has not started has nothing to mark. */}
              {canEdit && s.event.starts_at <= nowIso && season && (
                <ManualAttendance eventId={s.event.id} dateLabel={formatShortDate(s.event.starts_at, locale)} initial={manualRows(s.event.id)} />
              )}
              {!canEdit && manualCount(s.event.id) > 0 && (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-brand-purple-soft px-1.5 text-xs text-brand-purple-softer" data-testid="manual-count">
                  <AttendanceMark status="checked_in" manual className="size-2" />
                  {t("manualCount", { n: manualCount(s.event.id) })}
                </span>
              )}
              {canEdit && (
              <details className="group" data-testid="upload-details">
                <summary className={cn(smallBtn, "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden")} data-testid="upload-open">
                  <Upload aria-hidden />
                  {s.phase === "before" ? t("uploadBefore") : t("uploadAfter")}
                </summary>
                <div className="mt-3 border-t border-border pt-3">
                  <AttendanceImport eventId={s.event.id} phase={s.phase} />
                </div>
              </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
