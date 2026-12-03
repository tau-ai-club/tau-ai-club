import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMemberDirectory, type DirectoryMember } from "@/lib/members/directory";
import { linkedinUrl } from "@/lib/members/linkedin-url";
import { isNewLink } from "@/lib/members/linkedin-new";

export type LinkedinMember = Omit<DirectoryMember, "photo_url"> & { photo_url: string | null; linkedin: string; added_on: string | null };

/**
 * The Israel day each member's current LinkedIn link was added (DECISIONS 03.12), by member id.
 * member_linkedin_dates() is members only and returns only active members who have a link now.
 * No row: the link is older than the recording. null on an error.
 */
async function linkedinDates(supabase: SupabaseClient): Promise<Map<string, string> | null> {
  const { data, error } = await supabase.rpc("member_linkedin_dates");
  if (error || !Array.isArray(data)) return null;
  return new Map((data as { member_id: string; added_on: string | null }[]).filter((r) => r.added_on).map((r) => [r.member_id, r.added_on!]));
}

/**
 * "Connect on LinkedIn" (25.11): the club members with a LinkedIn link on their profile, without
 * the viewer. Nothing new is exposed: the people are member_directory() (members only, active
 * members only) and the link is the one member pages already show members (profiles is readable
 * by members only, RLS "members read profiles"). Only the linkedin key is read, never the other
 * links, and never an email or phone. Since 03.12 each also has the day the link was added (or
 * null: older). If the dates fail, everyone is simply "older". null on an error.
 */
export async function getLinkedinMembers(supabase: SupabaseClient, viewerId: string): Promise<LinkedinMember[] | null> {
  const [directory, profiles, dates] = await Promise.all([
    getMemberDirectory(supabase),
    supabase.from("profiles").select("member_id, linkedin:links->>linkedin"),
    linkedinDates(supabase),
  ]);
  if (!directory) return null;
  const { data, error } = profiles;
  if (error || !Array.isArray(data)) return null;
  const byMember = new Map<string, string>();
  for (const row of data as { member_id: string; linkedin: unknown }[]) {
    const url = linkedinUrl(row.linkedin);
    if (url) byMember.set(row.member_id, url);
  }
  return directory
    .filter((m) => m.id !== viewerId && byMember.has(m.id))
    .map((m) => ({ ...m, linkedin: byMember.get(m.id)!, added_on: dates?.get(m.id) ?? null }));
}

/**
 * For the marker (03.12): the ids of the members whose link is new (last 14 days), without the
 * viewer. Only ids, from member_linkedin_dates() alone: no names, no links. [] on an error.
 */
export async function getLinkedinNewIds(supabase: SupabaseClient, viewerId: string, today: string): Promise<string[]> {
  const dates = await linkedinDates(supabase);
  if (!dates) return [];
  return [...dates].filter(([id, day]) => id !== viewerId && isNewLink(day, today)).map(([id]) => id);
}

export type ShelfMember = Omit<DirectoryMember, "photo_url"> & {
  photo_url: string | null;
  /** The profile's LinkedIn address, or null when the member has none. */
  linkedin: string | null;
  added_on: string | null;
  /** The short bio members already see on each member's page (both languages), or null. */
  bio_he: string | null;
  bio_en: string | null;
};

/**
 * The members page (03.12, "המדף שלי"): everyone in the club except the viewer, each once, with the
 * LinkedIn link when there is one, the day it was added, and the bio. Nothing new is exposed: the
 * people are member_directory() (members only) and links and bios come from profiles, which
 * members can already read (RLS "members read profiles"). Only the linkedin key of links is read,
 * never an email or phone. null on an error.
 */
export async function getMembersShelf(supabase: SupabaseClient, viewerId: string): Promise<ShelfMember[] | null> {
  const [directory, profiles, dates] = await Promise.all([
    getMemberDirectory(supabase),
    supabase.from("profiles").select("member_id, bio_he, bio_en, linkedin:links->>linkedin"),
    linkedinDates(supabase),
  ]);
  if (!directory) return null;
  const { data, error } = profiles;
  if (error || !Array.isArray(data)) return null;
  const byMember = new Map<string, { linkedin: string | null; bio_he: string | null; bio_en: string | null }>();
  for (const row of data as { member_id: string; linkedin: unknown; bio_he: string | null; bio_en: string | null }[]) {
    byMember.set(row.member_id, { linkedin: linkedinUrl(row.linkedin), bio_he: row.bio_he || null, bio_en: row.bio_en || null });
  }
  return directory
    .filter((m) => m.id !== viewerId)
    .map((m) => {
      const p = byMember.get(m.id);
      return { ...m, linkedin: p?.linkedin ?? null, bio_he: p?.bio_he ?? null, bio_en: p?.bio_en ?? null, added_on: p?.linkedin ? (dates?.get(m.id) ?? null) : null };
    });
}
