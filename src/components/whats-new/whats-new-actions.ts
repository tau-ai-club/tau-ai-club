"use server";

import { getViewer } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { SiteUpdate } from "@/lib/whats-new/rules";

/**
 * For the "what's new" popup (DECISIONS 03.12). The header and layout are cached HTML, so a client
 * island asks this once per full page load, and only with the member hint. The answer is the
 * caller's own unseen big updates from my_unseen_updates() (members only; founders-only entries
 * only reach founders). Anyone else, or an error: an empty list. Nothing here is personal.
 */
export async function myUnseenUpdates(): Promise<SiteUpdate[]> {
  if (!authEnabled()) return [];
  const viewer = await getViewer();
  if (viewer.kind !== "member") return [];
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_unseen_updates");
  if (error || !Array.isArray(data)) return [];
  return data as SiteUpdate[];
}

/** Any way of closing the popup, or opening the archive, counts as seen (never moves backwards). */
export async function markUpdatesSeen(): Promise<void> {
  if (!authEnabled()) return;
  const viewer = await getViewer();
  if (viewer.kind !== "member") return;
  const supabase = await createClient();
  if (!supabase) return;
  await supabase.rpc("mark_updates_seen");
}
