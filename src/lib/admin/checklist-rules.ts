// The pre-session checklist (DECISIONS 01.12, newest row; steps of 30.11). Pure: no database client and
// nothing server-side, so a Playwright spec can import it.
//
// A session's list is its own rows once a founder has touched it; until then it is the default list
// (the template) as is. The five built-in steps carry an `auto_key` and tick themselves from the
// site's data; a step the founders add is ticked by hand. Any step can be marked "not needed".
// 'before' steps are late once the session starts; 'after' steps from the next day, Israel time.

export const CHECKLIST_PATH = "/admin/checklist";

export const PHASES = ["before", "after"] as const;
export type Phase = (typeof PHASES)[number];
export const AUTO_KEYS = ["luma_before", "pair", "material", "summary", "luma_after"] as const;
export type AutoKey = (typeof AUTO_KEYS)[number];
export type Mark = "done" | "not_needed";
export const isPhase = (v: unknown): v is Phase => PHASES.includes(v as Phase);

export type TemplateStep = {
  id: string;
  position: number;
  phase: Phase;
  title_he: string | null;
  title_en: string | null;
  auto_key: AutoKey | null;
  default_owner: string | null;
};

export type EventStepRow = {
  id: string;
  event_id: string;
  template_step_id: string | null;
  position: number;
  phase: Phase;
  title_he: string | null;
  title_en: string | null;
  auto_key: AutoKey | null;
  owner_id: string | null;
  mark: Mark | null;
  marked_by: string | null;
  marked_at: string | null;
};

/** One step as the screens see it, whether it is a saved row or still the template's. */
export type Step = {
  /** The event row's id, or null while the session still follows the template. */
  id: string | null;
  templateId: string | null;
  position: number;
  phase: Phase;
  title_he: string | null;
  title_en: string | null;
  autoKey: AutoKey | null;
  ownerId: string | null;
  mark: Mark | null;
  markedBy: string | null;
  markedAt: string | null;
};

/** When the site's own data says each built-in step is done (null = not yet). */
export type AutoFacts = Partial<Record<AutoKey, string | null>>;

export type StepState = "done" | "not_needed" | "late" | "open";
export type StepView = Step & { state: StepState; doneAt: string | null; doneBy: string | null; auto: boolean };

const byOrder = <T extends { phase: Phase; position: number }>(a: T, b: T) =>
  PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase) || a.position - b.position;

/**
 * The session's steps: its own rows once it has its own list (a row in event_checklists, even with
 * no steps left: a founder may empty it on purpose), else the default list.
 */
export function sessionSteps(template: readonly TemplateStep[], rows: readonly EventStepRow[], own = rows.length > 0): Step[] {
  if (own) {
    return rows
      .map((r) => ({
        id: r.id,
        templateId: r.template_step_id,
        position: r.position,
        phase: r.phase,
        title_he: r.title_he,
        title_en: r.title_en,
        autoKey: r.auto_key,
        ownerId: r.owner_id,
        mark: r.mark,
        markedBy: r.marked_by,
        markedAt: r.marked_at,
      }))
      .sort(byOrder);
  }
  return template
    .map((s) => ({
      id: null,
      templateId: s.id,
      position: s.position,
      phase: s.phase,
      title_he: s.title_he,
      title_en: s.title_en,
      autoKey: s.auto_key,
      ownerId: s.default_owner,
      mark: null,
      markedBy: null,
      markedAt: null,
    }))
    .sort(byOrder);
}

/** "YYYY-MM-DD" in Israel. */
export const israelDate = (iso: string, timeZone = "Asia/Jerusalem") =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));

/** True once a step that isn't done is late: 'before' from the start, 'after' from the next day. */
export function isDue(phase: Phase, event: { starts_at: string }, now: string): boolean {
  if (phase === "before") return Date.parse(now) >= Date.parse(event.starts_at);
  return israelDate(now) > israelDate(event.starts_at);
}

/** Where a step stands. A manual mark wins; else a built-in step is done when its data is there. */
export function stepView(step: Step, facts: AutoFacts, event: { starts_at: string }, now: string): StepView {
  const auto = step.autoKey !== null;
  const autoAt = step.autoKey ? (facts[step.autoKey] ?? null) : null;
  if (step.mark === "not_needed") return { ...step, state: "not_needed", doneAt: step.markedAt, doneBy: step.markedBy, auto };
  if (step.mark === "done") return { ...step, state: "done", doneAt: step.markedAt, doneBy: step.markedBy, auto };
  if (autoAt) return { ...step, state: "done", doneAt: autoAt, doneBy: null, auto };
  return { ...step, state: isDue(step.phase, event, now) ? "late" : "open", doneAt: null, doneBy: null, auto };
}

export function sessionView(steps: readonly Step[], facts: AutoFacts, event: { starts_at: string }, now: string) {
  const views = steps.map((s) => stepView(s, facts, event, now));
  const closed = views.filter((v) => v.state === "done" || v.state === "not_needed").length;
  const late = views.filter((v) => v.state === "late").length;
  return { steps: views, closed, total: views.length, late };
}

/** A manual "done" is only for a step the site can't check itself (30.11: no manual tick for those). */
export const canMarkDone = (step: Pick<Step, "autoKey">) => step.autoKey === null;

/**
 * The list a founder sends when saving an edit: order is the array order. `id` is the session step's
 * id (or the template step's while the session follows the default); `template_id` is the default
 * list's step it came from, used when the edit also becomes the default.
 */
export type EditStep = { id: string | null; template_id?: string | null; phase: Phase; title_he: string; title_en: string; owner_id: string | null };
/** Each edit says where it goes (DECISIONS 01.12, 20c4e0f): this session only, or the default for future sessions too. */
export type EditScope = "event" | "default";

/** Clean an edited list before it is sent: trimmed titles, one language fills the other, no empties. */
export function cleanEdit(list: readonly EditStep[]): EditStep[] {
  return list
    .map((s) => {
      const he = s.title_he.trim().slice(0, 120);
      const en = s.title_en.trim().slice(0, 120);
      return { ...s, title_he: he || en, title_en: en || he };
    })
    .filter((s) => s.title_he && isPhase(s.phase));
}

/**
 * Steps changed for this session only get the "רק במפגש הזה" tag (approved mock, saved-this-
 * session): a session with its own list, where the step was added there or differs from the
 * default step it came from (name, owner, before/after).
 */
export function onlyHere(step: Step, template: readonly TemplateStep[], own: boolean): boolean {
  if (!own) return false;
  const t = step.templateId ? template.find((x) => x.id === step.templateId) : undefined;
  if (!t) return true;
  return t.title_he !== step.title_he || t.title_en !== step.title_en || t.default_owner !== step.ownerId || t.phase !== step.phase;
}

/**
 * Whether a session's list differs from the default (the badge "שונה למפגש הזה" and "חזרה לברירת
 * המחדל"). A session can have its own rows and still match: ticking a step copies the list, and so
 * does saving "default for all future sessions" (the default becomes this list, 482fa83).
 */
export function differsFromDefault(steps: readonly Step[], template: readonly TemplateStep[], own: boolean): boolean {
  if (!own) return false;
  const rank = (x: { phase: Phase; position: number }) => (x.phase === "before" ? 0 : 1e6) + x.position;
  const mine = [...steps].sort((a, b) => rank(a) - rank(b));
  const def = [...template].sort((a, b) => rank(a) - rank(b));
  if (mine.length !== def.length) return true;
  return mine.some((s, i) => s.templateId !== def[i].id || onlyHere(s, template, own));
}
