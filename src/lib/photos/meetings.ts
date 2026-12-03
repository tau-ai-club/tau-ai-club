import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Locale } from "@/i18n/routing";
import { loc } from "@/lib/event-format";
import { getNow } from "@/lib/events";

/** One meeting for the members' photo views (DECISIONS 03.12). */
export type MeetingPhotos = {
  id: string;
  slug: string;
  /** Its place among the season's published meetings, in date order (1 = the first). */
  n: number;
  starts_at: string;
  title: string;
  photos: { id: string }[];
  drive: string | null;
};

type EventRow = { id: string; slug: string; title_he: string; title_en: string; starts_at: string };

/**
 * The meetings that have started, newest first, each with its photo ids and Drive link. Members only
 * (the reads are RLS-limited: published meetings, signed-in members). Photo ids only, never a URL:
 * the pictures come from /api/photos/<id>. The site never reads Drive. [] when there is no client.
 */
export async function getMeetingPhotos(supabase: SupabaseClient | null, locale: Locale): Promise<MeetingPhotos[]> {
  if (!supabase) return [];
  const [ev, ph, al] = await Promise.all([
    supabase.from("events").select("id, slug, title_he, title_en, starts_at").eq("status", "published").order("starts_at", { ascending: true }),
    supabase.from("meeting_photos").select("id, event_id, sort").order("sort"),
    supabase.from("meeting_albums").select("event_id, drive_url"),
  ]);
  const now = getNow().getTime();
  const byEvent = new Map<string, { id: string }[]>();
  for (const p of (ph.data ?? []) as { id: string; event_id: string }[]) byEvent.set(p.event_id, [...(byEvent.get(p.event_id) ?? []), { id: p.id }]);
  const drive = new Map(((al.data ?? []) as { event_id: string; drive_url: string }[]).map((a) => [a.event_id, a.drive_url]));
  return ((ev.data ?? []) as EventRow[])
    .map((e, i) => ({ e, n: i + 1 }))
    .filter(({ e }) => new Date(e.starts_at).getTime() <= now)
    .reverse()
    .map(({ e, n }) => ({
      id: e.id,
      slug: e.slug,
      n,
      starts_at: e.starts_at,
      title: loc(e, "title", locale) ?? e.slug,
      photos: byEvent.get(e.id) ?? [],
      drive: drive.get(e.id) ?? null,
    }));
}
