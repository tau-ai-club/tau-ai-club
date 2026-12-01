// The pre-session checklist's reads (DECISIONS 01.12). With the viewer's own client: RLS opens the
// checklist tables to founders and the site owner only; the facts the built-in steps tick from
// (Luma uploads, pAIr rounds, event files) are tables full access already reads.

import type { SupabaseClient } from "@supabase/supabase-js";
import { currentCohort, getSeasonUploads, type SessionUploads } from "@/lib/attendance/data";
import { getNow } from "@/lib/events";
import { sessionSteps, sessionView, type AutoFacts, type EventStepRow, type StepView, type TemplateStep } from "./checklist-rules";

export * from "./checklist-rules";

const TEMPLATE_COLS = "id, position, phase, title_he, title_en, auto_key, default_owner";
const STEP_COLS = "id, event_id, template_step_id, position, phase, title_he, title_en, auto_key, owner_id, mark, marked_by, marked_at";

export type SessionChecklist = {
  session: SessionUploads;
  /** True once a founder has saved this session's own list; false while it follows the default. */
  own: boolean;
  steps: StepView[];
  closed: number;
  total: number;
  late: number;
};

export type ChecklistSeason = { template: TemplateStep[]; sessions: SessionChecklist[]; now: string; error: boolean };

type FileRow = { event_id: string; kind: string; category: string; created_at: string };
type RoundRow = { id: string; event_id: string; created_at: string };

const earliest = (a: string | null | undefined, b: string) => (a && a < b ? a : b);

/** What the site's data already says for each session's built-in steps. */
async function autoFacts(supabase: SupabaseClient, sessions: readonly SessionUploads[]) {
  const ids = sessions.map((s) => s.event.id);
  const facts = new Map<string, AutoFacts>(sessions.map((s) => [s.event.id, { luma_before: s.before, luma_after: s.after }]));
  if (!ids.length) return { facts, error: false };
  const [files, rounds] = await Promise.all([
    supabase.from("event_files").select("event_id, kind, category, created_at").eq("status", "published").in("event_id", ids),
    supabase.from("pair_rounds").select("id, event_id, created_at").in("event_id", ids),
  ]);
  for (const f of (files.data ?? []) as FileRow[]) {
    const e = facts.get(f.event_id);
    if (!e) continue;
    if (f.kind === "lesson" || f.category === "summary") e.summary = earliest(e.summary, f.created_at);
    else e.material = earliest(e.material, f.created_at);
  }
  const roundRows = (rounds.data ?? []) as RoundRow[];
  const people = roundRows.length
    ? await supabase.from("pair_round_people").select("round_id, added_at").in("round_id", roundRows.map((r) => r.id))
    : { data: [], error: null };
  const firstPerson = new Map<string, string>();
  for (const p of (people.data ?? []) as { round_id: string; added_at: string }[]) firstPerson.set(p.round_id, earliest(firstPerson.get(p.round_id), p.added_at));
  for (const r of roundRows) {
    const at = firstPerson.get(r.id);
    const e = facts.get(r.event_id);
    if (e && at) e.pair = at; // set up = the round exists with its people
  }
  return { facts, error: Boolean(files.error || rounds.error || people.error) };
}

export async function getChecklistTemplate(supabase: SupabaseClient): Promise<TemplateStep[] | null> {
  const { data, error } = await supabase.from("checklist_template_steps").select(TEMPLATE_COLS).order("phase").order("position");
  return error ? null : ((data ?? []) as TemplateStep[]);
}

/** The steps of the given sessions (the template for any a founder hasn't touched). */
export async function buildChecklists(supabase: SupabaseClient, sessions: readonly SessionUploads[], now: string) {
  const ids = sessions.map((s) => s.event.id);
  const none = Promise.resolve({ data: [], error: null });
  const [template, rows, lists, auto] = await Promise.all([
    getChecklistTemplate(supabase),
    ids.length ? supabase.from("event_checklist_steps").select(STEP_COLS).in("event_id", ids) : none,
    ids.length ? supabase.from("event_checklists").select("event_id").in("event_id", ids) : none,
    autoFacts(supabase, sessions),
  ]);
  const ownList = new Set(((lists.data ?? []) as { event_id: string }[]).map((r) => r.event_id));
  const byEvent = new Map<string, EventStepRow[]>();
  for (const r of (rows.data ?? []) as EventStepRow[]) byEvent.set(r.event_id, [...(byEvent.get(r.event_id) ?? []), r]);
  const list: SessionChecklist[] = sessions.map((session) => {
    const own = ownList.has(session.event.id);
    const view = sessionView(sessionSteps(template ?? [], byEvent.get(session.event.id) ?? [], own), auto.facts.get(session.event.id) ?? {}, session.event, now);
    return { session, own, ...view };
  });
  return { template: template ?? [], sessions: list, error: Boolean(template === null || rows.error || lists.error || auto.error) };
}

/** Every published session of the season with its steps. */
export async function getChecklistSeason(supabase: SupabaseClient): Promise<ChecklistSeason> {
  const now = getNow().toISOString();
  const cohort = await currentCohort(supabase);
  const uploads = cohort ? await getSeasonUploads(supabase, cohort.id) : { sessions: [], error: false };
  const built = await buildChecklists(supabase, uploads.sessions, now);
  return { template: built.template, sessions: built.sessions, now, error: Boolean(built.error || uploads.error) };
}

/** One session's checklist (null when it isn't a published session of this season). */
export async function getSessionChecklist(supabase: SupabaseClient, eventId: string) {
  const season = await getChecklistSeason(supabase);
  const item = season.sessions.find((s) => s.session.event.id === eventId) ?? null;
  return { item, template: season.template, now: season.now, error: season.error };
}

export type ChecklistPerson = { member_id: string; full_name: string; photo_url: string | null; is_founder: boolean; jobs: string[] | null };

/** Who can own a step (founders and the job holders) and whoever a step names; founders and the owner only. */
export async function getChecklistPeople(supabase: SupabaseClient): Promise<ChecklistPerson[]> {
  const { data, error } = await supabase.rpc("checklist_people");
  return error ? [] : ((data ?? []) as ChecklistPerson[]);
}
