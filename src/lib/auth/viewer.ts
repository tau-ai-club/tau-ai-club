import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { allows, NO_ACCESS, type AdminAccess, type AdminArea } from "@/lib/auth/access";

export type { AdminAccess, AdminArea };

export type MemberRole = "member" | "admin";

export type Viewer =
  | { kind: "guest" }
  /** Signed in with Google, but the email isn't on the allowlist. */
  | { kind: "outsider"; email: string | null }
  | {
      kind: "member";
      email: string | null;
      member: { id: string; fullName: string; firstName: string; role: MemberRole };
    };

type CurrentMemberRow = { id: string; full_name: string | null; role: string };

/**
 * Who is looking at this request. Always dynamic (reads cookies), so use it only on
 * member/admin/auth pages, never on ISR public pages. Membership comes from the
 * database (`current_member()`, which matches the verified email), not from the JWT.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  await cookies(); // dynamic even when Supabase isn't configured
  const supabase = await createClient();
  if (!supabase) return { kind: "guest" };

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return { kind: "guest" };
  const email = typeof data.claims.email === "string" ? data.claims.email : null;

  const { data: rows } = await supabase.rpc("current_member");
  const row = (Array.isArray(rows) ? rows[0] : null) as CurrentMemberRow | null;
  if (!row) return { kind: "outsider", email };

  const fullName = String(row.full_name ?? "").trim();
  return {
    kind: "member",
    email,
    member: {
      id: row.id,
      fullName,
      firstName: fullName.split(/\s+/)[0] || fullName,
      role: row.role === "admin" ? "admin" : "member",
    },
  };
});

/** Members-only guard for Server Components. Guests → /login?next=path, outsiders → /members-only. */
export async function requireMember(path: string) {
  const viewer = await getViewer();
  if (viewer.kind === "member") return viewer;
  const locale = await getLocale();
  if (viewer.kind === "guest") {
    return redirect({ href: { pathname: "/login", query: { next: path } }, locale });
  }
  return redirect({ href: "/members-only", locale });
}

/** What the viewer may see in admin, from the database (see ./access), once per request. */
export const getAdminAccess = cache(async (): Promise<AdminAccess> => {
  const viewer = await getViewer();
  if (viewer.kind !== "member") return NO_ACCESS;
  const supabase = await createClient();
  if (!supabase) return NO_ACCESS;
  const { data, error } = await supabase.rpc("my_admin_access");
  const row = (Array.isArray(data) ? data[0] : null) as Record<string, unknown> | null;
  if (error || !row) return NO_ACCESS;
  return {
    full: row.full_access === true,
    material: row.material === true,
    pair: row.pair === true,
    // Full admins hold every job; `|| full` keeps founders' attendance tab before the column exists.
    attendance: row.attendance === true || row.full_access === true,
    // The edit right is the job alone (13.12): never implied by full access.
    attendanceEdit: row.attendance_edit === true,
    photos: row.photos === true || row.full_access === true,
    tools: row.tools === true || row.full_access === true,
    feedback: row.feedback === true || row.full_access === true,
    founder: row.founder === true,
    board: row.board === true,
  };
});

/**
 * Admin guard for Server Components. Default: full access (founders and the site owner). Content
 * pages pass "material", pAIr pages "pair", attendance pages "attendance". Anyone else gets a 404, the same as a non-admin.
 */
export async function requireAdmin(path: string, area: AdminArea = "full") {
  const viewer = await requireMember(path);
  if (!allows(await getAdminAccess(), area)) notFound();
  return viewer;
}

/**
 * Admin guard for Server Actions (each action is its own public endpoint), by area as requireAdmin.
 * Returns the cookie-aware client; RLS re-checks every query in the database.
 */
export async function adminClient(area: AdminArea = "full") {
  const viewer = await getViewer();
  const supabase = await createClient();
  if (viewer.kind !== "member" || !supabase || !allows(await getAdminAccess(), area)) {
    throw new Error("Admins only");
  }
  return supabase;
}

/**
 * Founders' tab guard for Server Components (DECISIONS 30.11). A founder is marked in management;
 * it isn't every admin. Anyone else gets a 404, as for the admin pages. RLS checks again.
 * With `{ owner: true }` the site owner passes too (the board and a task, read-only for them).
 */
export async function requireFounder(path: string, opts: { owner?: boolean } = {}) {
  const viewer = await requireMember(path);
  const access = await getAdminAccess();
  if (!(opts.owner ? access.board : access.founder)) notFound();
  return viewer;
}

/** Founders' guard for Server Actions; every RPC checks again in the database. */
export async function founderClient() {
  const viewer = await getViewer();
  const supabase = await createClient();
  if (viewer.kind !== "member" || !supabase) throw new Error("Founders only");
  const { data, error } = await supabase.rpc("is_founder");
  if (error || data !== true) throw new Error("Founders only");
  return { supabase, viewer };
}
