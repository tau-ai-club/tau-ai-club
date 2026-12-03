import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import type { Locale } from "@/i18n/routing";
import { requireMember } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { loc } from "@/lib/event-format";
import { cn } from "@/lib/utils";
import { panelClass } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";

export async function generateMetadata({ params }: PageProps<"/[locale]/photos">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "photos" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

type EventRow = { id: string; title_he: string; title_en: string; starts_at: string };

/**
 * Meeting photos, members only (DECISIONS 03.12). A PLAIN PLACEHOLDER: the staggered collage the
 * designer's picked option will give (not decided yet) replaces this. Per meeting: its photos (served by
 * /api/photos/<id>, members only) and a button to the meeting's Google Drive folder. The site never reads Drive.
 */
export default async function PhotosPage({ params }: PageProps<"/[locale]/photos">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireMember("/photos");
  const t = await getTranslations("photos");
  const supabase = await createClient();
  const [photos, albums] = supabase
    ? await Promise.all([
        supabase.from("meeting_photos").select("id, event_id, sort").order("sort"),
        supabase.from("meeting_albums").select("event_id, drive_url"),
      ])
    : [null, null];
  const byEvent = new Map<string, string[]>();
  for (const p of (photos?.data ?? []) as { id: string; event_id: string }[]) byEvent.set(p.event_id, [...(byEvent.get(p.event_id) ?? []), p.id]);
  const drive = new Map(((albums?.data ?? []) as { event_id: string; drive_url: string }[]).map((a) => [a.event_id, a.drive_url]));
  const ids = [...new Set([...byEvent.keys(), ...drive.keys()])];
  const { data: ev } = supabase && ids.length
    ? await supabase.from("events").select("id, title_he, title_en, starts_at").in("id", ids).order("starts_at", { ascending: false })
    : { data: [] };
  const events = (ev ?? []) as EventRow[];

  return (
    <main id="main" className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-10 sm:px-6">
      <header className="grid gap-2">
        <h1 className="text-[clamp(1.625rem,5vw,2.125rem)] leading-[1.15] font-extrabold text-fg">{t("title")}</h1>
        <p className="text-fg-muted">{t("intro")}</p>
      </header>
      {events.length === 0 ? (
        <p className="text-fg-muted" data-testid="photos-none">
          {t("none")}
        </p>
      ) : (
        <ul className="grid gap-6" data-testid="photos-meetings">
          {events.map((e) => {
            const title = loc(e, "title", locale) ?? "";
            const list = byEvent.get(e.id) ?? [];
            const link = drive.get(e.id);
            return (
              <li key={e.id} className={cn(panelClass, "grid gap-4 p-4 sm:p-5")} data-testid="photos-meeting">
                <h2 className="text-lg font-bold text-fg">
                  {title} · <bdi>{updateDate(e.starts_at, locale)}</bdi>
                </h2>
                {list.length > 0 && (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {list.map((id, i) => (
                      <li key={id}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/photos/${id}`} alt={t("photoAlt", { title, n: i + 1 })} loading="lazy" className="aspect-[4/3] w-full rounded-md object-cover" data-testid="meeting-photo" />
                      </li>
                    ))}
                  </ul>
                )}
                {link && (
                  <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-11 w-fit px-5 text-sm" data-testid="album-link">
                    {t("allPhotos")}
                    <ExternalLink aria-hidden />
                    <span className="sr-only">{t("newTab")}</span>
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
