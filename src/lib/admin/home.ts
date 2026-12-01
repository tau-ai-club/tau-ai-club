// The management area's home, idea 4 "squares" (DECISIONS 01.12). Reads only, with the viewer's own
// client, from tables the shipped permissions already open to full access (founders and the site
// owner): founder_tasks (the board), events, attendance, members, initiatives, and the checklist
// (./checklist, founders and the owner only). RLS decides what
// comes back; there is no new query shape the admin overview doesn't already make.

import type { SupabaseClient } from "@supabase/supabase-js";
import { currentCohort, getSeasonUploads, type SeasonEvent } from "@/lib/attendance/data";
import { getTasks, type FounderTask } from "@/lib/founders";
import { getNow } from "@/lib/events";
import { buildChecklists, type SessionChecklist } from "./checklist";
import { standing, type MemberSquare, type Standing } from "./home-rules";

export * from "./home-rules";
const STANDING_ORDER: Record<Standing, number> = { cannot: 0, close: 1, on_track: 2, reached: 3 };

export type PendingInitiative = { id: string; title_he: string | null; title_en: string | null; submitted_at: string };

export type ManageHomeData = {
  tasks: FounderTask[] | null;
  next: SeasonEvent | null;
  /** The next session's checklist (DECISIONS 01.12), and the last one's while it still has late steps. */
  nextChecklist: SessionChecklist | null;
  lastChecklist: SessionChecklist | null;
  members: MemberSquare[];
  /** Sessions of the season not over yet (the next one included). */
  left: number;
  initiatives: PendingInitiative[];
  error: boolean;
};

export async function getManageHome(supabase: SupabaseClient): Promise<ManageHomeData> {
  const cohort = await currentCohort(supabase);
  const [tasks, uploads, mem, ini] = await Promise.all([
    getTasks(supabase),
    cohort ? getSeasonUploads(supabase, cohort.id) : null,
    supabase.from("members").select("id, full_name").eq("status", "active").order("full_name"),
    supabase.from("initiatives").select("id, title_he, title_en, submitted_at").eq("status", "pending").order("submitted_at"),
  ]);
  const sessions = uploads?.sessions ?? [];
  const past = sessions.filter((s) => s.phase === "after").map((s) => s.event.id);
  const left = sessions.length - past.length;
  const att = past.length
    ? await supabase.from("attendance").select("member_id").eq("status", "checked_in").in("event_id", past)
    : { data: [], error: null };
  const came = new Map<string, number>();
  for (const r of (att.data ?? []) as { member_id: string }[]) came.set(r.member_id, (came.get(r.member_id) ?? 0) + 1);
  const next = sessions.find((s) => s.next) ?? null;
  const last = sessions.filter((s) => s.phase === "after").at(-1) ?? null;
  const cl = await buildChecklists(supabase, [last, next].filter((s) => s !== null), getNow().toISOString());
  const checklistOf = (s: typeof next) => (s ? (cl.sessions.find((c) => c.session.event.id === s.event.id) ?? null) : null);
  const lastChecklist = checklistOf(last);
  const members = ((mem.data ?? []) as { id: string; full_name: string | null }[])
    .map((m) => {
      const attended = came.get(m.id) ?? 0;
      return { id: m.id, name: String(m.full_name ?? "").trim(), attended, left, standing: standing(attended, left) };
    })
    .sort((a, b) => STANDING_ORDER[a.standing] - STANDING_ORDER[b.standing] || a.name.localeCompare(b.name));

  return {
    tasks,
    next: next?.event ?? null,
    nextChecklist: checklistOf(next),
    lastChecklist: lastChecklist && lastChecklist.late > 0 ? lastChecklist : null,
    members,
    left,
    initiatives: (ini.data ?? []) as PendingInitiative[],
    error: Boolean(cl.error || tasks === null || uploads?.error || mem.error || ini.error || att.error),
  };
}
