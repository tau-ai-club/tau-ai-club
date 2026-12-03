import { NextResponse, type NextRequest } from "next/server";
import { routeClient } from "@/lib/auth/route-client";
import { hasAuthCookie } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const deny = () => new NextResponse("members only", { status: 403, headers: NO_STORE });

/**
 * GET /api/photos/<id> → a 60-second signed URL for a meeting photo, for members only (DECISIONS 03.12).
 * Two locks: RLS on meeting_photos hides the row from non-members and for unpublished meetings, and
 * Storage RLS on the private `meeting-photos` bucket refuses to sign an object that no photo row of a
 * published meeting points at.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/photos/[id]">) {
  if (!hasAuthCookie(request.cookies.getAll().map((c) => c.name))) return deny();
  const rc = routeClient(request);
  if (!rc) return deny();
  const { supabase, apply } = rc;

  const { id } = await ctx.params;
  if (!UUID.test(id)) return apply(new NextResponse("not found", { status: 404, headers: NO_STORE }));

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return apply(deny());

  const { data: photo } = await supabase.from("meeting_photos").select("path").eq("id", id).maybeSingle();
  if (!photo) return apply(new NextResponse("not found", { status: 404, headers: NO_STORE }));

  const { data: signed, error } = await supabase.storage.from("meeting-photos").createSignedUrl(photo.path, 60);
  if (error || !signed?.signedUrl) return apply(new NextResponse("not found", { status: 404, headers: NO_STORE }));
  return apply(NextResponse.redirect(signed.signedUrl, { status: 303, headers: NO_STORE }));
}
