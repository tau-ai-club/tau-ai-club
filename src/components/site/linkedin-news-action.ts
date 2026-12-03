"use server";

import { getViewer } from "@/lib/auth/viewer";
import { getNow } from "@/lib/events";
import { getLinkedinNewIds } from "@/lib/members/linkedin";
import { israelDay } from "@/lib/members/linkedin-new";
import { createClient } from "@/lib/supabase/server";
import { authEnabled } from "@/lib/supabase/config";

/**
 * For the header's "n new on LinkedIn" next to Members (DECISIONS 03.12). The header is cached
 * HTML, so a client island asks this once per page load, and only with the member hint. The
 * answer is for the caller only and comes from the database: members get their own id (the key of
 * their marks in this browser) and the ids of the members whose link is new (last 30 days), from
 * member_linkedin_dates() (members only). No names, no links. Anyone else, or an error: null.
 */
export async function linkedinNews(): Promise<{ viewerId: string; ids: string[] } | null> {
  if (!authEnabled()) return null;
  const viewer = await getViewer();
  if (viewer.kind !== "member") return null;
  const supabase = await createClient();
  if (!supabase) return null;
  return { viewerId: viewer.member.id, ids: await getLinkedinNewIds(supabase, viewer.member.id, israelDay(getNow())) };
}
