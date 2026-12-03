"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { adminClient } from "@/lib/auth/viewer";
import { str } from "@/lib/admin/content";
import { MAX_PHOTOS, MAX_PHOTO_BYTES, PHOTO_TYPES, checkPhotoBytes, isDriveUrl, photoExt, photoPath, photoPathExt } from "@/lib/photos/rules";
import type { ActionState } from "@/components/admin/action-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = "meeting-photos";

/**
 * Meeting photos (DECISIONS 03.12). Everything here needs the 'photos' job (founders and the site owner
 * hold it too); every database function and Storage rule checks it again. Photos go from the person's
 * browser straight to the PRIVATE bucket, like the lecturer's slides:
 *   1. startPhotoUpload: checks the name, type, size and that there's room, then issues a one-time
 *      signed upload URL for a fresh name, <meeting slug>/<uuid>.<jpg|png|webp>. Nobody but the job
 *      can read that object until a photo row points at it.
 *   2. the browser PUTs the file (the bucket enforces jpeg/png/webp and 8 MB);
 *   3. finishPhotoUpload: downloads the object and checks its real size and bytes, then lists it for
 *      members (photos_register, which holds the limit of 10). A file that fails is removed.
 */
export type PhotoStart = { ok: true; url: string; path: string; contentType: string } | { ok: false; message: string };

export async function startPhotoUpload(input: { event_id: string; name: string; size: number }): Promise<PhotoStart> {
  const supabase = await adminClient("photos");
  const t = await getTranslations("photos");
  const ext = photoExt(String(input?.name ?? ""));
  const size = Number(input?.size);
  if (!UUID.test(String(input?.event_id)) || !ext || !Number.isFinite(size) || size <= 0) return { ok: false, message: t("errorType") };
  if (size > MAX_PHOTO_BYTES) return { ok: false, message: t("errorSize") };
  const { data: event } = await supabase.from("events").select("id, slug").eq("id", input.event_id).maybeSingle();
  if (!event) return { ok: false, message: t("errorFailed") };
  const { count } = await supabase.from("meeting_photos").select("id", { count: "exact", head: true }).eq("event_id", event.id);
  if ((count ?? 0) >= MAX_PHOTOS) return { ok: false, message: t("errorFull", { max: MAX_PHOTOS }) };
  const path = photoPath(event.slug, randomUUID(), ext);
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    console.error("[photos] signed upload failed", error?.message);
    return { ok: false, message: t("errorFailed") };
  }
  return { ok: true, url: data.signedUrl, path, contentType: PHOTO_TYPES[ext] };
}

export async function finishPhotoUpload(input: { event_id: string; path: string }): Promise<ActionState> {
  const supabase = await adminClient("photos");
  const t = await getTranslations("photos");
  const path = String(input?.path ?? "");
  if (!UUID.test(String(input?.event_id))) return { ok: false, message: t("errorFailed") };
  const { data: event } = await supabase.from("events").select("id, slug").eq("id", input.event_id).maybeSingle();
  const ext = event ? photoPathExt(event.slug, path) : null;
  // Not an object name this server issued for this meeting: leave it alone (never delete by a made-up path).
  if (!event || !ext) return { ok: false, message: t("errorFailed") };
  const drop = () => supabase.storage.from(BUCKET).remove([path]);
  try {
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !blob) return { ok: false, message: t("errorFailed") };
    if (blob.size === 0 || blob.size > MAX_PHOTO_BYTES) {
      await drop();
      return { ok: false, message: blob.size === 0 ? t("errorType") : t("errorSize") };
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!checkPhotoBytes(ext, bytes)) {
      await drop();
      return { ok: false, message: t("errorType") };
    }
    const { error: regError } = await supabase.rpc("photos_register", { p_event: event.id, p_path: path });
    if (regError) {
      await drop();
      return { ok: false, message: regError.message.includes("too_many_photos") ? t("errorFull", { max: MAX_PHOTOS }) : t("errorFailed") };
    }
    revalidatePath("/[locale]/admin/photos", "page");
    return { ok: true, message: t("uploaded") };
  } catch (e) {
    console.error("[photos] finish failed", e instanceof Error ? e.message : e);
    await drop().catch(() => {});
    return { ok: false, message: t("errorFailed") };
  }
}

/** Take a photo off the meeting, then remove its file (a file can't be deleted by SQL). */
export async function removePhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("photos");
  const t = await getTranslations("photos");
  const id = str(fd, "id");
  if (!UUID.test(id)) return { ok: false, message: t("errorFailed") };
  const { data, error } = await supabase.rpc("photos_remove", { p_id: id });
  if (error) return { ok: false, message: t("errorFailed") };
  if (typeof data === "string" && data) await supabase.storage.from(BUCKET).remove([data]);
  revalidatePath("/[locale]/admin/photos", "page");
  return { ok: true, message: t("removed") };
}

/** Move a photo one place earlier or later (the first is the big one in the collage). */
export async function movePhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("photos");
  const t = await getTranslations("photos");
  const id = str(fd, "id");
  const eventId = str(fd, "event_id");
  const dir = str(fd, "dir") === "up" ? -1 : 1;
  if (!UUID.test(id) || !UUID.test(eventId)) return { ok: false, message: t("errorFailed") };
  const { data } = await supabase.from("meeting_photos").select("id").eq("event_id", eventId).order("sort");
  const ids = (data ?? []).map((r) => r.id as string);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true, message: "" };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const { error } = await supabase.rpc("photos_set_order", { p_event: eventId, p_ids: ids });
  if (error) return { ok: false, message: t("errorFailed") };
  revalidatePath("/[locale]/admin/photos", "page");
  return { ok: true, message: t("moved") };
}

/** Set (or clear) the meeting's Google Drive folder link. The site never reads Drive. */
export async function saveAlbum(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("photos");
  const t = await getTranslations("photos");
  const eventId = str(fd, "event_id");
  const url = str(fd, "drive_url");
  if (!UUID.test(eventId)) return { ok: false, message: t("errorFailed") };
  if (url && !isDriveUrl(url)) return { ok: false, message: t("errorLink") };
  const { error } = await supabase.rpc("photos_set_album", { p_event: eventId, p_url: url });
  if (error) return { ok: false, message: error.message.includes("bad_link") ? t("errorLink") : t("errorFailed") };
  revalidatePath("/[locale]/admin/photos", "page");
  revalidatePath("/[locale]/photos", "page");
  return { ok: true, message: url ? t("linkSaved") : t("linkCleared") };
}
