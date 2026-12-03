"use server";

import { getTranslations } from "next-intl/server";
import { getViewer } from "@/lib/auth/viewer";
import { getNow } from "@/lib/events";
import { NOTE_MAX, feedbackErrorKey, parseScore } from "@/lib/feedback/rules";
import { authEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MyFeedback = { score: number; improve: string; keep: string } | null;
export type PendingFeedback = { id: string; slug: string; title_he: string; title_en: string } | null;
export type SaveResult = { ok: boolean; message: string };

async function memberClient() {
  if (!authEnabled()) return null;
  const viewer = await getViewer();
  return viewer.kind === "member" ? await createClient() : null;
}

/**
 * Meeting feedback for members (DECISIONS 03.12, look 2). The member's OWN answer for a meeting, to fill the
 * card and the note steps. RLS lets a member read only their own row; anyone else, or an error: null.
 */
export async function myFeedback(eventId: string): Promise<MyFeedback> {
  const supabase = await memberClient();
  if (!supabase || !UUID.test(String(eventId))) return null;
  const { data } = await supabase.from("meeting_feedback").select("score, improve_note, keep_note").eq("event_id", eventId).maybeSingle();
  if (!data) return null;
  return { score: data.score as number, improve: (data.improve_note as string | null) ?? "", keep: (data.keep_note as string | null) ?? "" };
}

/**
 * Give or change my answer: one database function does the save and checks the rules again (the meeting
 * is published and has started, the score is 1 to 5, the notes fit). A tap on the score saves the score
 * alone (the notes already given are sent back unchanged); the last step sends the notes.
 */
export async function saveAnswer(input: { event_id: string; score: number; improve: string; keep: string }): Promise<SaveResult> {
  const t = await getTranslations("feedback");
  const supabase = await memberClient();
  if (!supabase) return { ok: false, message: t("errorFailed") };
  const score = parseScore(input?.score);
  const improve = String(input?.improve ?? "").trim();
  const keep = String(input?.keep ?? "").trim();
  if (!UUID.test(String(input?.event_id))) return { ok: false, message: t("errorFailed") };
  if (score === null) return { ok: false, message: t("errorScore") };
  if (improve.length > NOTE_MAX || keep.length > NOTE_MAX) return { ok: false, message: t("errorTooLong", { max: NOTE_MAX }) };
  const { error } = await supabase.rpc("save_my_feedback", { p_event: input.event_id, p_score: score, p_improve: improve || null, p_keep: keep || null });
  if (error) {
    const key = feedbackErrorKey(error.message);
    return { ok: false, message: key === "notOpen" ? t("errorNotOpen") : key === "tooLong" ? t("errorTooLong", { max: NOTE_MAX }) : t("errorFailed") };
  }
  return { ok: true, message: "" };
}

/**
 * For the one-time popup after a meeting: the latest meeting that ended in the last 7 days and that
 * the caller hasn't answered. Null for anyone else. Nothing personal in the answer.
 */
export async function myPendingFeedback(): Promise<PendingFeedback> {
  const supabase = await memberClient();
  if (!supabase) return null;
  const now = getNow();
  const from = new Date(now.getTime() - 7 * 864e5).toISOString();
  const { data: ev } = await supabase
    .from("events")
    .select("id, slug, title_he, title_en")
    .eq("status", "published")
    .lte("ends_at", now.toISOString())
    .gte("ends_at", from)
    .order("ends_at", { ascending: false })
    .limit(1);
  const e = ev?.[0] as { id: string; slug: string; title_he: string; title_en: string } | undefined;
  if (!e) return null;
  const { data: mine } = await supabase.from("meeting_feedback").select("score").eq("event_id", e.id).maybeSingle();
  return mine ? null : e;
}
