"use server";

import { getAdminAccess } from "@/lib/auth/viewer";
import { authEnabled } from "@/lib/supabase/config";

/**
 * For the header's admin link (DECISIONS 25.11). The header is cached HTML, the same for
 * everyone, so a client island asks this once per page load, and only in a browser with the
 * member hint. The answer comes from the database (getViewer → current_member()), never from a
 * cookie, and only says whether the caller themself is an admin. The admin pages check again on
 * the server (requireAdmin) and RLS checks every query; this only decides whether to show a link.
 */
export async function viewerIsAdmin(): Promise<boolean> {
  if (!authEnabled()) return false;
  // Any admin access (DECISIONS 30.11): full, or an editor's own job. The role alone isn't enough.
  const a = await getAdminAccess();
  return a.full || a.material || a.pair;
}

/**
 * For the header's founders link (DECISIONS 30.11), the same way: asked only in a browser with the
 * member hint, answered by the database (is_founder(): marked in management, not every admin),
 * only about the caller. The founders' pages check again (requireFounder) and RLS checks every query.
 */
export async function viewerIsFounder(): Promise<boolean> {
  if (!authEnabled()) return false;
  // Founders, and the site owner (reads the board, DECISIONS 30.11).
  return (await getAdminAccess()).board;
}
