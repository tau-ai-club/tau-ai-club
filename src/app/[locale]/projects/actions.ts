"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { COVER_BUCKET, MAX_COVER_BYTES, isCoverName, isUuid, readProjectFields } from "@/lib/projects/types";
import { REPORT_KINDS } from "@/lib/toolbox/types";
import { PHOTO_TYPES, checkPhotoBytes, photoExt } from "@/lib/photos/rules";
import type { ActionState } from "@/components/admin/action-form";

/**
 * Projects: the member's writes (DECISIONS 06.12). Each action is its own public endpoint, so each checks
 * membership here; every write is also a database function that knows the caller. Nothing here trusts a field.
 */

async function memberClient() {
  const viewer = await getViewer();
  const supabase = await createClient();
  if (viewer.kind !== "member" || !supabase) throw new Error("Members only");
  return { supabase, viewer };
}

function revalidateProjects(slug?: string) {
  revalidatePath("/[locale]/projects", "page");
  revalidatePath("/[locale]/shared", "page");
  if (slug) revalidatePath(`/[locale]/projects/${slug}`, "page");
}

function dbErrorKey(message: string) {
  if (/too many uploads/i.test(message)) return "errorTooManyUploads" as const;
  if (/bad image/i.test(message)) return "errorImage" as const;
  if (/too many projects/i.test(message)) return "errorTooMany" as const;
  if (/too many reports/i.test(message)) return "errorTooManyReports" as const;
  if (/builder/i.test(message)) return "errorBuilders" as const;
  return "errorGeneric" as const;
}

export async function addProject(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("projects"), getLocale()]);
  const fields = readProjectFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const { data, error } = await supabase.rpc("project_add", fields);
  if (error || typeof data !== "string") return { ok: false, message: t(dbErrorKey(error?.message ?? "")) };
  revalidateProjects(data);
  return redirect({ href: `/projects/${data}?added=1`, locale });
}

export async function updateProject(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("projects"), getLocale()]);
  const id = String(fd.get("id") ?? "");
  const slug = String(fd.get("slug") ?? "");
  if (!isUuid(id) || !/^project-[a-z0-9]{10}$/.test(slug)) return { ok: false, message: t("errorGeneric") };
  const fields = readProjectFields(fd);
  if (typeof fields === "string") return { ok: false, message: t(fields) };
  const { data, error } = await supabase.rpc("project_update", { p_id: id, ...fields });
  if (error) return { ok: false, message: t(dbErrorKey(error.message)) };
  const released = Array.isArray(data) ? data.filter((x): x is string => typeof x === "string" && isCoverName(x)) : [];
  if (released.length) await supabase.storage.from(COVER_BUCKET).remove(released).catch(() => {});
  revalidateProjects(slug);
  return redirect({ href: `/projects/${slug}`, locale });
}

/** A builder takes their project down (an admin can show it again). */
export async function hideProject(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await memberClient();
  const [t, locale] = await Promise.all([getTranslations("projects"), getLocale()]);
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) return { ok: false, message: t("errorGeneric") };
  const { error } = await supabase.rpc("project_set_status", { p_id: id, p_status: "hidden" });
  if (error) return { ok: false, message: t("errorGeneric") };
  revalidateProjects();
  return redirect({ href: "/projects", locale });
}

export type Toggle = { ok: true; on: boolean; count?: number } | { ok: false };

export async function toggleProjectVote(id: string): Promise<Toggle> {
  const { supabase } = await memberClient();
  if (!isUuid(String(id))) return { ok: false };
  const { data, error } = await supabase.rpc("project_toggle_vote", { p_id: id });
  const r = data as { voted?: unknown; count?: unknown } | null;
  if (error || !r || typeof r.voted !== "boolean" || typeof r.count !== "number") return { ok: false };
  revalidatePath("/[locale]/projects", "page");
  return { ok: true, on: r.voted, count: r.count };
}

export async function reportProject(id: string, kind: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await memberClient();
  const t = await getTranslations("projects");
  const text = typeof reason === "string" ? reason.trim() : "";
  if (!isUuid(String(id)) || !(REPORT_KINDS as readonly string[]).includes(kind) || text.length > 300) return { ok: false, message: t("reportErrorReason") };
  const { error } = await supabase.rpc("project_report", { p_id: id, p_kind: kind, p_reason: text || null });
  if (error) return { ok: false, message: t(error.message.match(/too many reports/i) ? "errorTooManyReports" : "errorGeneric") };
  return { ok: true, message: t("reportSent") };
}

/**
 * The cover goes from the member's browser straight to the private `project-covers` bucket, as the Toolbox images do:
 * start (a name issued to this member, a signed upload URL for exactly that name), the browser PUTs the file (the
 * bucket enforces type and 3 MB), then finish reads it back and checks its real bytes, removing it if it is not an image.
 */
export type CoverStart = { ok: true; url: string; path: string; contentType: string } | { ok: false; message: string };

export async function startCoverUpload(input: { name: string; size: number }): Promise<CoverStart> {
  const { supabase } = await memberClient();
  const t = await getTranslations("projects");
  const ext = photoExt(String(input?.name ?? ""));
  const size = Number(input?.size);
  if (!ext || !Number.isFinite(size) || size <= 0) return { ok: false, message: t("coverErrorType") };
  if (size > MAX_COVER_BYTES) return { ok: false, message: t("coverErrorSize") };
  const { data: path, error } = await supabase.rpc("project_upload_start", { p_ext: ext });
  if (error || typeof path !== "string" || !isCoverName(path)) return { ok: false, message: t(dbErrorKey(error?.message ?? "")) };
  const { data, error: signError } = await supabase.storage.from(COVER_BUCKET).createSignedUploadUrl(path);
  if (signError || !data?.signedUrl) {
    console.error("[projects] signed upload failed", signError?.message);
    return { ok: false, message: t("errorGeneric") };
  }
  return { ok: true, url: data.signedUrl, path, contentType: PHOTO_TYPES[ext] };
}

export async function finishCoverUpload(input: { path: string }): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await memberClient();
  const t = await getTranslations("projects");
  const path = String(input?.path ?? "");
  const ext = isCoverName(path) ? photoExt(path) : null;
  if (!ext) return { ok: false, message: t("errorGeneric") };
  const drop = () => supabase.storage.from(COVER_BUCKET).remove([path]);
  try {
    const { data: blob, error } = await supabase.storage.from(COVER_BUCKET).download(path);
    if (error || !blob) return { ok: false, message: t("coverErrorInterrupted") };
    if (blob.size === 0 || blob.size > MAX_COVER_BYTES) {
      await drop();
      return { ok: false, message: blob.size === 0 ? t("coverErrorType") : t("coverErrorSize") };
    }
    if (!checkPhotoBytes(ext, new Uint8Array(await blob.arrayBuffer()))) {
      await drop();
      return { ok: false, message: t("coverErrorType") };
    }
    return { ok: true, message: "" };
  } catch (e) {
    console.error("[projects] cover check failed", e instanceof Error ? e.message : e);
    await drop().catch(() => {});
    return { ok: false, message: t("errorGeneric") };
  }
}
