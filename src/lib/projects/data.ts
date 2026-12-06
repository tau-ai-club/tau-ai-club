import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signPhotos } from "@/lib/members/photos";
import { COVER_BUCKET, type Project } from "./types";

/**
 * Projects, read with the member's own session through project_cards() (members only in the database; a guest gets
 * nothing). One project by slug, or the list; `member` limits it to what that member built. null on an error.
 */
export async function getProjects(supabase: SupabaseClient, opts: { slug?: string; member?: string } = {}): Promise<Project[] | null> {
  const { data, error } = await supabase.rpc("project_cards", { p_slug: opts.slug ?? null, p_member: opts.member ?? null });
  if (error || !Array.isArray(data)) return null;
  return data as Project[];
}

/** Short-lived signed URLs for covers (the bucket is private) and for the builders' photos, both for members only. */
export async function signProjectMedia(supabase: SupabaseClient, projects: Project[]) {
  const covers = new Map<string, string>();
  const paths = [...new Set(projects.map((p) => p.cover_path).filter((x): x is string => !!x))];
  if (paths.length) {
    const { data } = await supabase.storage.from(COVER_BUCKET).createSignedUrls(paths, 3600);
    for (const row of data ?? []) if (row.path && row.signedUrl) covers.set(row.path, row.signedUrl);
  }
  const photos = await signPhotos(supabase, projects.flatMap((p) => p.builders.map((b) => b.photo_url)));
  return { covers, photos };
}
