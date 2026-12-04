"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { adminClient } from "@/lib/auth/viewer";
import type { ActionState } from "@/components/admin/action-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Toolbox admin (DECISIONS 04.12): the 'tools' job, founders and the site owner. Hide or restore an
 * item, and close its open reports. Each action checks the job here; the database functions check it
 * again, and nobody writes the tables directly.
 */
export async function setToolStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("tools");
  const t = await getTranslations("toolbox");
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!UUID.test(id) || (status !== "published" && status !== "hidden")) return { ok: false, message: t("adminError") };
  const { error } = await supabase.rpc("tool_set_status", { p_id: id, p_status: status });
  if (error) return { ok: false, message: t("adminError") };
  revalidatePath("/[locale]/toolbox", "page");
  revalidatePath("/[locale]/toolbox/[slug]", "page");
  revalidatePath("/[locale]/admin/toolbox", "page");
  return { ok: true, message: t("adminSaved") };
}

export async function resolveToolReports(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await adminClient("tools");
  const t = await getTranslations("toolbox");
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { ok: false, message: t("adminError") };
  const { error } = await supabase.rpc("tool_resolve_reports", { p_id: id });
  if (error) return { ok: false, message: t("adminError") };
  revalidatePath("/[locale]/admin/toolbox", "page");
  return { ok: true, message: t("adminSaved") };
}
