import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

/**
 * What the signed-in viewer has done in the Toolbox: the items they saved, voted for and added
 * (ids). The public pages are cached HTML, so a small client island asks this after load. Always
 * answers for the caller only (RLS: own saves, own votes, own items); a guest gets empty lists.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const none = { signedIn: false, saved: [], voted: [], mine: [] };
  const headers = { "Cache-Control": "private, no-store" };
  const viewer = await getViewer();
  if (viewer.kind !== "member") return NextResponse.json(none, { headers });
  const supabase = await createClient();
  if (!supabase) return NextResponse.json(none, { headers });
  const [saves, votes, mine] = await Promise.all([
    supabase.from("tool_saves").select("tool_id"),
    supabase.from("tool_votes").select("tool_id"),
    supabase.from("tools").select("id").eq("added_by", viewer.member.id),
  ]);
  const ids = (r: { data: { tool_id?: string; id?: string }[] | null }) => (r.data ?? []).map((x) => x.tool_id ?? x.id).filter((x): x is string => typeof x === "string");
  return NextResponse.json({ signedIn: true, saved: ids(saves), voted: ids(votes), mine: ids(mine) }, { headers });
}
