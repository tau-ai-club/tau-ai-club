"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { fetchGithubRepo, mayAsk } from "@/lib/toolbox/github";
import { MAX_TOOL_IMAGE_BYTES, REPORT_KINDS, isImageName, parseGithubRepo, readToolFields, type GithubInfo, type ToolFields } from "@/lib/toolbox/types";
import { PHOTO_TYPES, checkPhotoBytes, photoExt } from "@/lib/photos/rules";
import type { ActionState } from "@/components/admin/action-form";

/**
 * The Toolbox: the member's writes (DECISIONS 04.12). Each action is its own public endpoint, so each
 * checks membership here; every write is also a database function that knows the caller (RLS and
 * the RPCs check again). Nothing here trusts a field or an id from the form.
 */

const IMAGE_BUCKET = "tool-images";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function memberClient() {
  const viewer = await getViewer();
  const supabase = await createClient();
  if (viewer.kind !== "member" || !supabase) throw new Error("Members only");
  return { supabase, viewer };
}

function revalidateToolbox(slug?: string) {
  revalidatePath("/[locale]/toolbox", "page");
  // The item pages are cached for five minutes: a hide or an edit must show at once.
  revalidatePath("/[locale]/toolbox/[slug]", "page");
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

/**
 * The GitHub numbers for an item: asked again here from the link in the form, never taken from the
 * browser. Counts against the member's lookup limit (the shared hourly budget); when that is used up
 * or GitHub fails, the item is saved with the repo and no numbers. When GitHub answers, the link is
 * set to the canonical repo address, because the database ties the numbers to the link.
 */
async function githubFields(
  source: string | null,
  memberKey: string,
): Promise<{ gh: Pick<ToolFields, "p_gh_repo" | "p_gh_stars" | "p_gh_license" | "p_gh_pushed_at">; source: string | null }> {
  const none = { p_gh_repo: null, p_gh_stars: null, p_gh_license: null, p_gh_pushed_at: null };
  if (!source) return { gh: none, source };
  const repo = parseGithubRepo(source);
  if (!repo) return { gh: none, source };
  // No numbers without a lookup; the repo alone is kept only so the page can say it is a GitHub link.
  if (!mayAsk(memberKey)) return { gh: { ...none, p_gh_repo: repo }, source };
  const res = await fetchGithubRepo(source);
  if (!res.ok) return { gh: { ...none, p_gh_repo: repo }, source };
  return { gh: { p_gh_repo: res.info.repo, p_gh_stars: res.info.stars, p_gh_license: res.info.license, p_gh_pushed_at: res.info.pushedAt }, source: res.info.url };
}

function dbErrorKey(message: string) {
  if (/too many uploads/i.test(message)) return "errorTooManyUploads" as const;
  if (/bad image/i.test(message)) return "errorImage" as const;
  if (/too many tools today/i.test(message)) return "errorTooMany" as const;
  if (/too many reports/i.test(message)) return "errorTooManyReports" as const;
  return "errorGeneric" as const;
}

export async function addTool(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, viewer } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("toolbox"), getLocale()]);
  const fields = readToolFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const { gh, source } = await githubFields(fields.p_source_url, viewer.kind === "member" ? String(viewer.member.id) : "");
  const { data, error } = await supabase.rpc("tool_add", { ...fields, p_source_url: source, ...gh });
  if (error || typeof data !== "string") return { ok: false, message: t(dbErrorKey(error?.message ?? "")) };
  revalidateToolbox(data);
  return redirect({ href: `/toolbox/${data}?added=1`, locale });
}

export async function updateTool(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase, viewer } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("toolbox"), getLocale()]);
  const id = String(fd.get("id") ?? "");
  const slug = String(fd.get("slug") ?? "");
  if (!UUID.test(id) || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(slug)) return { ok: false, message: t("errorGeneric") };
  const fields = readToolFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const { gh, source } = await githubFields(fields.p_source_url, viewer.kind === "member" ? String(viewer.member.id) : "");
  const { data, error } = await supabase.rpc("tool_update", { p_id: id, ...fields, p_source_url: source, ...gh });
  if (error) return { ok: false, message: t(dbErrorKey(error.message)) };
  // Images the item no longer uses: remove the files (best effort; the database already let go of them).
  const released = Array.isArray(data) ? data.filter((x): x is string => typeof x === "string" && isImageName(x)) : [];
  if (released.length) await supabase.storage.from(IMAGE_BUCKET).remove(released).catch(() => {});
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

export async function reportTool(id: string, kind: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await memberClient();
  const t = await getTranslations("toolbox");
  const text = typeof reason === "string" ? reason.trim() : "";
  if (!UUID.test(String(id)) || !(REPORT_KINDS as readonly string[]).includes(kind) || text.length > 300) return { ok: false, message: t("reportErrorReason") };
  const { error } = await supabase.rpc("tool_report", { p_id: id, p_kind: kind, p_reason: text || null });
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

/**
 * Before / after screenshots go from the member's browser straight to the public `tool-images` bucket:
 *   1. startToolImageUpload: checks the name and size, asks the database for a name issued to this
 *      member (tool_upload_start: a random uuid and the extension, max 12 a day), and signs an upload URL
 *      for exactly that name; the bucket only lets this member write it;
 *   2. the browser PUTs the file (the bucket enforces jpeg / png / webp and 5 MB);
 *   3. finishToolImageUpload: reads the object back, checks its size and its real bytes, and removes it
 *      if it isn't a real image. Only then does the form hold the name.
 * tool_add / tool_update accept only names the caller was issued and that exist in the bucket.
 */
export type ImageStart = { ok: true; url: string; path: string; contentType: string } | { ok: false; message: string };

export async function startToolImageUpload(input: { name: string; size: number }): Promise<ImageStart> {
  const { supabase } = await memberClient();
  const t = await getTranslations("toolbox");
  const ext = photoExt(String(input?.name ?? ""));
  const size = Number(input?.size);
  if (!ext || !Number.isFinite(size) || size <= 0) return { ok: false, message: t("imageErrorType") };
  if (size > MAX_TOOL_IMAGE_BYTES) return { ok: false, message: t("imageErrorSize") };
  const { data: path, error } = await supabase.rpc("tool_upload_start", { p_ext: ext });
  if (error || typeof path !== "string" || !isImageName(path)) return { ok: false, message: t(dbErrorKey(error?.message ?? "")) };
  const { data, error: signError } = await supabase.storage.from(IMAGE_BUCKET).createSignedUploadUrl(path);
  if (signError || !data?.signedUrl) {
    console.error("[toolbox] signed upload failed", signError?.message);
    return { ok: false, message: t("errorGeneric") };
  }
  return { ok: true, url: data.signedUrl, path, contentType: PHOTO_TYPES[ext] };
}

export async function finishToolImageUpload(input: { path: string }): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await memberClient();
  const t = await getTranslations("toolbox");
  const path = String(input?.path ?? "");
  const ext = isImageName(path) ? photoExt(path) : null;
  // Not a name this server issued: leave it alone (never delete by a made-up path).
  if (!ext) return { ok: false, message: t("errorGeneric") };
  const drop = () => supabase.storage.from(IMAGE_BUCKET).remove([path]);
  try {
    const { data: blob, error } = await supabase.storage.from(IMAGE_BUCKET).download(path);
    if (error || !blob) return { ok: false, message: t("imageErrorInterrupted") };
    if (blob.size === 0 || blob.size > MAX_TOOL_IMAGE_BYTES) {
      await drop();
      return { ok: false, message: blob.size === 0 ? t("imageErrorType") : t("imageErrorSize") };
    }
    if (!checkPhotoBytes(ext, new Uint8Array(await blob.arrayBuffer()))) {
      await drop();
      return { ok: false, message: t("imageErrorType") };
    }
    return { ok: true, message: "" };
  } catch (e) {
    console.error("[toolbox] image check failed", e instanceof Error ? e.message : e);
    await drop().catch(() => {});
    return { ok: false, message: t("errorGeneric") };
  }
}
