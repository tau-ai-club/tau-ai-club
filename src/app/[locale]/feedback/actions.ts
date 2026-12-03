"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getViewer } from "@/lib/auth/viewer";
import { str } from "@/lib/admin/content";
import { NOTE_MAX, feedbackErrorKey, parseScore } from "@/lib/feedback/rules";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/components/admin/action-form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Give or change my answer for a meeting (DECISIONS 03.12). Members only. One database function does the
 * save and checks the rules again: the meeting is published and has started, the score is 1 to 5, the
 * notes fit. The answer is the member's own: nothing here sends or returns anyone else's.
 */
export async function saveFeedback(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getTranslations("feedback");
  const viewer = authEnabled() ? await getViewer() : null;
  const supabase = viewer?.kind === "member" ? await createClient() : null;
  if (!supabase) return { ok: false, message: t("errorFailed") };
  const event = str(fd, "event_id");
  const score = parseScore(str(fd, "score"));
  const improve = str(fd, "improve");
  const keep = str(fd, "keep");
  if (!UUID.test(event)) return { ok: false, message: t("errorFailed") };
  if (score === null) return { ok: false, message: t("errorScore") };
  if (improve.length > NOTE_MAX || keep.length > NOTE_MAX) return { ok: false, message: t("errorTooLong", { max: NOTE_MAX }) };
  const { error } = await supabase.rpc("save_my_feedback", { p_event: event, p_score: score, p_improve: improve || null, p_keep: keep || null });
  if (error) {
    const key = feedbackErrorKey(error.message);
    return { ok: false, message: key === "notOpen" ? t("errorNotOpen") : key === "tooLong" ? t("errorTooLong", { max: NOTE_MAX }) : t("errorFailed") };
  }
  revalidatePath("/[locale]/feedback", "page");
  return { ok: true, message: t("saved") };
}
