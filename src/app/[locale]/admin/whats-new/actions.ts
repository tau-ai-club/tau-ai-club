"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { adminClient } from "@/lib/auth/viewer";
import { contentErrorKey, str } from "@/lib/admin/content";
import { BUTTON_MAX, LINE_MAX, TITLE_MAX, isSitePath } from "@/lib/whats-new/rules";
import type { ActionState } from "@/components/admin/action-form";

/**
 * Write a "what's new" entry (DECISIONS 03.12): one database function does the whole save and
 * checks the rules again (admins only; lengths; the link is a path of this site). `intent`
 * is "publish" or "draft"; publishing an entry that's already out keeps its date, so editing
 * never shows it again. Founders and the owner only (area "full"); RLS and the function re-check.
 */
export async function saveUpdate(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("full");
  const t = await getTranslations("whatsNew");
  const ta = await getTranslations("admin");
  const v = {
    title_he: str(fd, "title_he"),
    title_en: str(fd, "title_en") || null,
    line_he: str(fd, "line_he"),
    line_en: str(fd, "line_en") || null,
    button_he: str(fd, "button_he"),
    button_en: str(fd, "button_en") || null,
    link: str(fd, "link"),
  };
  if (!v.title_he || !v.line_he || !v.button_he || !v.link) return { ok: false, message: ta("errorRequired") };
  if (
    v.title_he.length > TITLE_MAX || (v.title_en?.length ?? 0) > TITLE_MAX ||
    v.line_he.length > LINE_MAX || (v.line_en?.length ?? 0) > LINE_MAX ||
    v.button_he.length > BUTTON_MAX || (v.button_en?.length ?? 0) > BUTTON_MAX ||
    !isSitePath(v.link)
  ) {
    return { ok: false, message: ta("errorInvalid") };
  }
  const id = str(fd, "id") || null;
  const publish = str(fd, "intent") === "publish";
  const { error } = await supabase.rpc("admin_save_update", {
    p_id: id,
    p_title_he: v.title_he,
    p_title_en: v.title_en,
    p_line_he: v.line_he,
    p_line_en: v.line_en,
    p_button_he: v.button_he,
    p_button_en: v.button_en,
    p_link: v.link,
    p_audience: "members",
    p_publish: publish,
  });
  if (error) return { ok: false, message: ta(contentErrorKey(error.code)) };
  revalidatePath("/[locale]/admin/whats-new", "page");
  return { ok: true, message: publish ? t("adminPublished") : t("adminDraftSaved") };
}

export async function deleteUpdate(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("full");
  const t = await getTranslations("whatsNew");
  const ta = await getTranslations("admin");
  const { error } = await supabase.rpc("admin_delete_update", { p_id: str(fd, "id") });
  if (error) return { ok: false, message: ta(contentErrorKey(error.code)) };
  revalidatePath("/[locale]/admin/whats-new", "page");
  return { ok: true, message: t("adminDeleted") };
}
