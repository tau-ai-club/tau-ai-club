"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { founderClient } from "@/lib/auth/viewer";
import { cleanEdit, isPhase, type EditScope, type EditStep, type Mark } from "@/lib/admin/checklist-rules";

// The pre-session checklist (DECISIONS 01.12; migration 20261201120000_session_checklist). Every
// action is its own public endpoint, so each one checks the caller is a founder (founderClient), and
// every RPC checks again in the database and stamps who and when itself. Nothing here writes a
// table directly.

export type ChecklistResult = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const MARKS: readonly (Mark | null)[] = ["done", "not_needed", null];
type Ok = "marked" | "saved" | "savedDefault" | "reset";

async function result(error: { code?: string; message?: string } | null, ok: Ok): Promise<ChecklistResult> {
  const t = await getTranslations("checklist");
  if (error) {
    const code = error.code ?? "";
    const key =
      code === "P0002" || code === "23503"
        ? "errorGone"
        : code === "54000"
          ? "errorTooMany"
          : code === "23514" && /owner/.test(error.message ?? "")
            ? "errorOwner"
            : code === "23514"
              ? "errorName"
              : "errorGeneric";
    return { ok: false, message: t(key) };
  }
  revalidatePath("/[locale]/admin", "page");
  revalidatePath("/[locale]/admin/checklist", "page");
  revalidatePath("/[locale]/admin/checklist/[eventId]", "page");
  return { ok: true, message: t(ok) };
}

/**
 * Tick a step done, mark it not needed, or clear it. A session that still follows the default list
 * gets its own copy first (in the RPC), so the step is named by its template id until then.
 */
export async function markStep(eventId: string, step: { id: string | null; templateId: string | null }, mark: Mark | null): Promise<ChecklistResult> {
  const { supabase } = await founderClient();
  const ev = uuidOrNull(eventId);
  const id = uuidOrNull(step.id);
  const tid = uuidOrNull(step.templateId);
  if (!ev || (!id && !tid) || !MARKS.includes(mark)) return result({ code: "22023" }, "marked");
  const { error } = await supabase.rpc("checklist_mark", { p_event: ev, p_step: id, p_template_step: id ? null : tid, p_mark: mark });
  return result(error, "marked");
}

const payload = (list: readonly EditStep[]) =>
  cleanEdit(list).map((s) => ({ id: uuidOrNull(s.id), phase: isPhase(s.phase) ? s.phase : "before", title_he: s.title_he, title_en: s.title_en, owner_id: uuidOrNull(s.owner_id) }));

/**
 * Save an edited list (order, names, owners; steps left out are removed). The founder chooses each
 * time (DECISIONS 01.12, 20c4e0f): "event" changes this session only; "default" also makes this list
 * the default for future sessions, in the same transaction (p_also_default), so either both change
 * or neither does. Sessions that already started keep theirs (in the RPC).
 */
export async function saveSteps(eventId: string, list: readonly EditStep[], scope: EditScope): Promise<ChecklistResult> {
  const { supabase } = await founderClient();
  const ev = uuidOrNull(eventId);
  if (!ev || (scope !== "event" && scope !== "default")) return result({ code: "22023" }, "saved");
  const { error } = await supabase.rpc("checklist_save_event", { p_event: ev, p_steps: payload(list), p_also_default: scope === "default" });
  return result(error, scope === "default" ? "savedDefault" : "saved");
}

/** Back to the default list: the session drops its own list (and its ticks). */
export async function resetSession(eventId: string): Promise<ChecklistResult> {
  const { supabase } = await founderClient();
  const ev = uuidOrNull(eventId);
  if (!ev) return result({ code: "22023" }, "reset");
  const { error } = await supabase.rpc("checklist_reset_event", { p_event: ev });
  return result(error, "reset");
}
