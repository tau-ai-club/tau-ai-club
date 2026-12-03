"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MeetingCollage } from "@/components/photos/meeting-collage";
import { cn } from "@/lib/utils";

/** A meeting with the labels already written (server side), so the island has no dates to format. */
export type PhotoMeeting = { id: string; slug: string; n: number; date: string; title: string; photos: { id: string }[]; drive: string | null };

/** The tab's meeting from the URL hash: #photos-<slug>. */
const slugFromHash = (hash: string) => (hash.startsWith("#photos-") ? decodeURIComponent(hash.slice(8)) : null);

/**
 * The "תמונות" tab of שיעורים (DECISIONS 03.12, placement A): a row of meeting chips (newest first),
 * then the stepped collage of the chosen meeting with the number square and the Drive square.
 * No photo count anywhere. The chosen meeting is kept in the hash (#photos-<slug>), so a lesson
 * page's "all photos" link and the old /photos?m=<slug> land on the right one. All meetings are
 * passed in, so switching is instant and the page stays one cached-shape render.
 */
export function PhotosTab({ meetings }: { meetings: PhotoMeeting[] }) {
  const t = useTranslations("photos");
  const first = meetings.find((m) => m.photos.length > 0) ?? meetings[0] ?? null;
  const [slug, setSlug] = useState<string | null>(first?.slug ?? null);

  useEffect(() => {
    const sync = () => {
      const s = slugFromHash(window.location.hash);
      if (s && meetings.some((m) => m.slug === s)) setSlug(s);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [meetings]);

  if (meetings.length === 0) {
    return (
      <p className="text-fg-muted" data-testid="photos-none">
        {t("none")}
      </p>
    );
  }
  const current = meetings.find((m) => m.slug === slug) ?? first!;

  return (
    <div className="grid gap-1" data-testid="photos-tab">
      <nav aria-label={t("pickMeeting")} className="flex gap-2 overflow-x-auto pb-2" data-testid="photos-chips">
        {meetings.map((m) => {
          const on = m.id === current.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setSlug(m.slug);
                window.history.replaceState(window.history.state, "", `#photos-${m.slug}`);
              }}
              className={cn(
                "inline-flex min-h-11 flex-none items-center gap-2 rounded-full border px-4 text-[0.9375rem] whitespace-nowrap transition-colors",
                on ? "border-brand-purple bg-brand-purple text-white" : "border-border-strong text-fg-muted hover:text-fg",
              )}
              data-testid="photos-chip"
            >
              <b className={cn("font-mono font-medium", on ? "text-white" : "text-brand-purple-soft")}>{m.n}</b>
              <bdi>{m.date}</bdi>
            </button>
          );
        })}
      </nav>
      {current.photos.length > 0 ? (
        <MeetingCollage key={current.id} photos={current.photos} number={current.n} date={current.date} title={current.title} drive={current.drive} />
      ) : (
        <section className="mt-6 grid max-w-xl justify-items-start gap-3 rounded-xl border border-dashed border-border-strong bg-surface p-6" data-testid="photos-empty">
          <h2 className="text-xl font-bold text-fg">{t("emptyTitle", { n: current.n })}</h2>
          <p className="max-w-[50ch] text-fg-muted">{t("emptyBody")}</p>
          {current.drive && (
            <a href={current.drive} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 px-5 text-sm" data-testid="album-link">
              {t("driveFolder")}
              <span className="sr-only"> {t("newTab")}</span>
            </a>
          )}
        </section>
      )}
    </div>
  );
}
