"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { fetchGithubRepo, mayAsk } from "@/lib/toolbox/github";
import { parseGithubRepo, readToolFields, type GithubInfo, type ToolFields } from "@/lib/toolbox/types";
import type { ActionState } from "@/components/admin/action-form";

/**
 * The Toolbox: the member's writes (DECISIONS 04.12). Each action is its own public endpoint, so each
 * checks membership here; every write is also a database function that knows the caller (RLS and
 * the RPCs check again). Nothing here trusts a field or an id from the form.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function memberClient() {
  const viewer = await getViewer();
  const supabase = await createClient();
  if (viewer.kind !== "member" || !supabase) throw new Error("Members only");
  return { supabase, viewer };
}

function revalidateToolbox(slug?: string) {
  revalidatePath("/[locale]/toolbox", "page");
  if (slug) revalidatePath(`/[locale]/toolbox/${slug}`, "page");
  revalidatePath("/[locale]/admin/toolbox", "page");
}

export type GithubLookup = { ok: true; info: GithubInfo } | { ok: false; message: string };

/** The form's "fill in from GitHub" button. Members only; limited per member; the fetch is in lib/toolbox/github. */
export async function lookupGithub(url: string): Promise<GithubLookup> {
  const { viewer } = await memberClient();
  const t = await getTranslations("toolbox");
  if (typeof url !== "string" || !parseGithubRepo(url)) return { ok: false, message: t("ghInvalid") };
  const key = viewer.kind === "member" ? String(viewer.member.id) : "";
  if (!mayAsk(key)) return { ok: false, message: t("ghRateLimited") };
  const res = await fetchGithubRepo(url);
  if (res.ok) return { ok: true, info: res.info };
  const message = { invalid: t("ghInvalid"), not_found: t("ghNotFound"), rate_limited: t("ghRateLimited"), unavailable: t("ghUnavailable") }[res.reason];
  return { ok: false, message };
}

/** The GitHub numbers for an item: asked again here from the link in the form, never taken from the browser. */
async function githubFields(source: string | null): Promise<Pick<ToolFields, "p_gh_repo" | "p_gh_stars" | "p_gh_license" | "p_gh_pushed_at">> {
  const none = { p_gh_repo: null, p_gh_stars: null, p_gh_license: null, p_gh_pushed_at: null };
  if (!source) return none;
  const repo = parseGithubRepo(source);
  if (!repo) return none;
  const res = await fetchGithubRepo(source);
  if (!res.ok) return { ...none, p_gh_repo: repo };
  return { p_gh_repo: res.info.repo, p_gh_stars: res.info.stars, p_gh_license: res.info.license, p_gh_pushed_at: res.info.pushedAt };
}

function dbErrorKey(message: string) {
  if (/too many tools today/i.test(message)) return "errorTooMany" as const;
  if (/too many reports/i.test(message)) return "errorTooManyReports" as const;
  return "errorGeneric" as const;
}

export async function addTool(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("toolbox"), getLocale()]);
  const fields = readToolFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const gh = await githubFields(fields.p_source_url);
  const { data, error } = await supabase.rpc("tool_add", { ...fields, ...gh });
  if (error || typeof data !== "string") return { ok: false, message: t(dbErrorKey(error?.message ?? "")) };
  revalidateToolbox(data);
  return redirect({ href: `/toolbox/${data}?added=1`, locale });
}

export async function updateTool(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("toolbox"), getLocale()]);
  const id = String(fd.get("id") ?? "");
  const slug = String(fd.get("slug") ?? "");
  if (!UUID.test(id) || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) return { ok: false, message: t("errorGeneric") };
  const fields = readToolFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const gh = await githubFields(fields.p_source_url);
  const { error } = await supabase.rpc("tool_update", { p_id: id, ...fields, ...gh });
  if (error) return { ok: false, message: t(dbErrorKey(error.message)) };
  revalidateToolbox(slug);
  return redirect({ href: `/toolbox/${slug}`, locale });
}

export type Toggle = { ok: true; on: boolean; count?: number } | { ok: false };

export async function toggleSave(id: string): Promise<Toggle> {
  const { supabase } = await memberClient();
  if (!UUID.test(String(id))) return { ok: false };
  const { data, error } = await supabase.rpc("tool_toggle_save", { p_id: id });
  if (error || typeof data !== "boolean") return { ok: false };
  revalidatePath("/[locale]/me", "page");
  return { ok: true, on: data };
}

export async function toggleVote(id: string): Promise<Toggle> {
  const { supabase } = await memberClient();
  if (!UUID.test(String(id))) return { ok: false };
  const { data, error } = await supabase.rpc("tool_toggle_vote", { p_id: id });
  const r = data as { voted?: unknown; count?: unknown } | null;
  if (error || !r || typeof r.voted !== "boolean" || typeof r.count !== "number") return { ok: false };
  revalidatePath("/[locale]/toolbox", "page");
  return { ok: true, on: r.voted, count: r.count };
}

export async function reportTool(id: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await memberClient();
  const t = await getTranslations("toolbox");
  const text = typeof reason === "string" ? reason.trim() : "";
  if (!UUID.test(String(id)) || text.length < 1 || text.length > 300) return { ok: false, message: t("reportErrorReason") };
  const { error } = await supabase.rpc("tool_report", { p_id: id, p_reason: text });
  if (error) return { ok: false, message: t(error.message.match(/too many reports/i) ? "errorTooManyReports" : "errorGeneric") };
  revalidatePath("/[locale]/admin/toolbox", "page");
  return { ok: true, message: t("reportSent") };
}

/** The owner takes their own item down (an admin can show it again). */
export async function hideMyTool(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("toolbox"), getLocale()]);
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("tool_set_status", { p_id: id, p_status: "hidden" });
  if (error) return { ok: false, message: t("errorGeneric") };
  revalidateToolbox();
  return redirect({ href: "/toolbox", locale });
}
