import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { getNow } from "@/lib/events";
import { loc } from "@/lib/event-format";
import { MAX_PHOTOS } from "@/lib/photos/rules";
import { cn } from "@/lib/utils";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { PhotoUploader } from "@/components/admin/photos/photo-uploader";
import { dangerBtn, hintClass, inputClass, labelClass, panelClass, panelTitle, smallBtn } from "@/components/admin/styles";
import { updateDate } from "@/components/whats-new/update-tile";
import { movePhoto, removePhoto, saveAlbum } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[locale]/admin/photos">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "photos" });
  return { title: t("adminTitle"), robots: { index: false, follow: false } };
}

type EventRow = { id: string; slug: string; title_he: string; title_en: string; starts_at: string; status: string };
type PhotoRow = { id: string; path: string; sort: number };

/**
 * Meeting photos (DECISIONS 03.12), for the photos job (founders and the site owner too). Pick a
 * meeting; set its Google Drive folder link; upload up to 10 photos; order and remove them. The
 * thumbnails here are 10-minute signed URLs from the private bucket. The member-facing look is
 * still being designed: /photos is a plain placeholder.
 */
export default async function AdminPhotosPage({ params, searchParams }: PageProps<"/[locale]/admin/photos">) {
  const { locale: l } = await params;
  const locale = l as Locale;
  setRequestLocale(locale);
  await requireAdmin("/admin/photos", "photos");
  const t = await getTranslations("photos");
  const ta = await getTranslations("admin");
  const supabase = await createClient();
  const { event: wanted } = await searchParams;
  const { data: eventData, error } = supabase
    ? await supabase.from("events").select("id, slug, title_he, title_en, starts_at, status").order("starts_at", { ascending: false })
    : { data: null, error: null };
  const events = (eventData ?? []) as EventRow[];
  const now = getNow().getTime();
  // Default to the latest meeting that has started.
  const current = events.find((e) => e.slug === wanted) ?? events.find((e) => new Date(e.starts_at).getTime() <= now) ?? events[0] ?? null;

  let photos: PhotoRow[] = [];
  let driveUrl = "";
  const thumbs = new Map<string, string>();
  if (supabase && current) {
    const [p, a] = await Promise.all([
      supabase.from("meeting_photos").select("id, path, sort").eq("event_id", current.id).order("sort"),
      supabase.from("meeting_albums").select("drive_url").eq("event_id", current.id).maybeSingle(),
    ]);
    photos = (p.data ?? []) as PhotoRow[];
    driveUrl = (a.data as { drive_url: string } | null)?.drive_url ?? "";
    if (photos.length) {
      const { data: signed } = await supabase.storage.from("meeting-photos").createSignedUrls(photos.map((x) => x.path), 600);
      for (const s of signed ?? []) if (s.path && s.signedUrl) thumbs.set(s.path, s.signedUrl);
    }
  }

  return (
    <div className="grid gap-8">
      <AdminHeader title={t("adminTitle")} body={t("adminBody", { max: MAX_PHOTOS })} alert={error ? ta("errorGeneric") : null} />
      {events.length === 0 ? (
        <p className="text-fg-muted">{t("noMeetings")}</p>
      ) : (
        <nav aria-label={t("pickMeeting")} className="flex flex-wrap gap-2" data-testid="photos-meetings">
          {events.map((e) => (
            <Link
              key={e.id}
              href={{ pathname: "/admin/photos", query: { event: e.slug } }}
              aria-current={current?.id === e.id ? "page" : undefined}
              // A long meeting title wraps inside the chip instead of widening the page on a phone (A17).
              className={cn(smallBtn, "h-auto min-h-10 max-w-full py-2 text-start leading-snug whitespace-normal", current?.id === e.id && "border-brand-purple text-fg")}
            >
              {loc(e, "title", locale)} · <bdi>{updateDate(e.starts_at, locale)}</bdi>
              {e.status !== "published" && ` · ${t("draftMeeting")}`}
            </Link>
          ))}
        </nav>
      )}
      {current && (
        <>
          <section aria-labelledby="album" className={cn(panelClass, "grid gap-3 p-4 sm:p-5")}>
            <h2 id="album" className={panelTitle}>
              {t("albumTitle")}
            </h2>
            <ActionForm action={saveAlbum} className="grid gap-3">
              <input type="hidden" name="event_id" value={current.id} />
              <label className={labelClass}>
                {t("albumLabel")}
                <input
                  type="url"
                  name="drive_url"
                  dir="ltr"
                  defaultValue={driveUrl}
                  placeholder="https://drive.google.com/drive/folders/…"
                  maxLength={300}
                  className={inputClass}
                  data-testid="album-url"
                />
              </label>
              <p className={hintClass}>{t("albumHint")}</p>
              <button type="submit" className="btn btn-primary h-10 w-fit px-5 text-sm">
                {t("saveLink")}
              </button>
            </ActionForm>
          </section>
          <section aria-labelledby="photos" className={cn(panelClass, "grid gap-4 p-4 sm:p-5")}>
            <h2 id="photos" className={panelTitle}>
              {t("photosTitle", { count: photos.length, max: MAX_PHOTOS })}
            </h2>
            <PhotoUploader eventId={current.id} free={MAX_PHOTOS - photos.length} />
            {photos.length > 0 && (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="admin-photos">
                {photos.map((p, i) => (
                  <li key={p.id} className="grid gap-2 rounded-md border border-border p-2" data-testid="admin-photo">
                    {thumbs.get(p.path) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbs.get(p.path)} alt={t("previewAlt", { n: i + 1 })} className="aspect-[4/3] w-full rounded-sm object-cover" loading="lazy" />
                    ) : (
                      <p className="text-sm text-fg-subtle">{t("noPreview")}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-fg-subtle">{i + 1}</span>
                      {(["up", "down"] as const).map((dir) => (
                        <ActionForm key={dir} action={movePhoto}>
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="event_id" value={current.id} />
                          <input type="hidden" name="dir" value={dir} />
                          <button type="submit" className={smallBtn} disabled={dir === "up" ? i === 0 : i === photos.length - 1}>
                            {dir === "up" ? t("earlier") : t("later")}
                          </button>
                        </ActionForm>
                      ))}
                      <ActionForm action={removePhoto} confirmText={t("removeConfirm")}>
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className={dangerBtn}>
                          {t("remove")}
                        </button>
                      </ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
