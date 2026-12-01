import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { canMarkDone, cleanEdit, differsFromDefault, isDue, sessionSteps, sessionView, type EventStepRow, type TemplateStep } from "../../src/lib/admin/checklist-rules";

// The pre-session checklist (DECISIONS 01.12). Pure rules, plus source checks: founders write only
// through the RPCs, the site owner gets no write controls, editors don't get the screens.

const root = path.join(__dirname, "..", "..");
const src = (p: string) => readFileSync(path.join(root, p), "utf8");

const tpl = (id: string, o: Partial<TemplateStep>): TemplateStep => ({ id, position: 1, phase: "before", title_he: id, title_en: id, auto_key: null, default_owner: null, ...o });
const row = (id: string, o: Partial<EventStepRow>): EventStepRow => ({
  id,
  event_id: "ev",
  template_step_id: null,
  position: 1,
  phase: "before",
  title_he: id,
  title_en: id,
  auto_key: null,
  owner_id: null,
  mark: null,
  marked_by: null,
  marked_at: null,
  ...o,
});
// A session on Thursday 03.12 at 18:00 Israel time (16:00 UTC).
const EVENT = { starts_at: "2026-12-03T16:00:00Z" };

test.describe("pre-session checklist", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("a session follows the default list until it has its own rows", () => {
    const template = [tpl("t2", { position: 2 }), tpl("t1", { position: 1, auto_key: "luma_before", default_owner: "m1" }), tpl("t3", { phase: "after", position: 1 })];
    const fromTemplate = sessionSteps(template, []);
    expect(fromTemplate.map((s) => [s.templateId, s.id, s.ownerId])).toEqual([
      ["t1", null, "m1"],
      ["t2", null, null],
      ["t3", null, null],
    ]);
    const own = sessionSteps(template, [row("r1", { title_he: "צעד שלנו" })]);
    expect(own.map((s) => s.id)).toEqual(["r1"]);
    // A session whose list a founder emptied on purpose stays empty (its row in event_checklists).
    expect(sessionSteps(template, [], true)).toEqual([]);
  });

  test("the badge says 'changed' only when the session's own list differs from the default", () => {
    const template = [tpl("t1", { position: 1 }), tpl("t2", { position: 2 })];
    const copy = [row("r1", { template_step_id: "t1", title_he: "t1", title_en: "t1" }), row("r2", { template_step_id: "t2", position: 2, title_he: "t2", title_en: "t2" })];
    expect(differsFromDefault(sessionSteps(template, []), template, false)).toBe(false);
    // Own rows that match (after a tick, or after "default for all future sessions"): not changed.
    expect(differsFromDefault(sessionSteps(template, copy), template, true)).toBe(false);
    // A renamed step, a missing step, an added step, or a new order: changed.
    expect(differsFromDefault(sessionSteps(template, [{ ...copy[0], title_he: "אחר" }, copy[1]]), template, true)).toBe(true);
    expect(differsFromDefault(sessionSteps(template, [copy[0]]), template, true)).toBe(true);
    expect(differsFromDefault(sessionSteps(template, [...copy, row("r3", { position: 3 })]), template, true)).toBe(true);
    expect(differsFromDefault(sessionSteps(template, [{ ...copy[1], position: 1 }, { ...copy[0], position: 2 }]), template, true)).toBe(true);
  });

  test("before steps are late from the start, after steps from the next day (Israel time)", () => {
    expect(isDue("before", EVENT, "2026-12-03T15:59:00Z")).toBe(false);
    expect(isDue("before", EVENT, "2026-12-03T16:00:00Z")).toBe(true);
    // 23:30 in Israel on the session's day is still the same day.
    expect(isDue("after", EVENT, "2026-12-03T21:30:00Z")).toBe(false);
    // 00:30 in Israel the next day.
    expect(isDue("after", EVENT, "2026-12-03T22:30:00Z")).toBe(true);
  });

  test("states: a mark wins, built-in steps tick from the data, the rest go late", () => {
    const steps = sessionSteps(
      [],
      [
        row("a", { auto_key: "luma_before", position: 1 }),
        row("b", { position: 2 }),
        row("c", { position: 3, mark: "not_needed", marked_by: "m1", marked_at: "2026-12-01T10:00:00Z" }),
        row("d", { phase: "after", position: 1, mark: "done", marked_by: "m2", marked_at: "2026-12-04T08:00:00Z" }),
        row("e", { phase: "after", position: 2, auto_key: "summary" }),
      ],
    );
    const v = sessionView(steps, { luma_before: "2026-12-02T19:40:00Z" }, EVENT, "2026-12-04T09:00:00Z");
    expect(v.steps.map((s) => [s.id, s.state])).toEqual([
      ["a", "done"],
      ["b", "late"],
      ["c", "not_needed"],
      ["d", "done"],
      ["e", "late"],
    ]);
    expect([v.closed, v.total, v.late]).toEqual([3, 5, 2]);
    expect(v.steps[0].doneAt).toBe("2026-12-02T19:40:00Z");
    expect(v.steps[3].doneBy).toBe("m2");
    // 30.11: no manual tick for a step the site checks itself.
    expect(canMarkDone({ autoKey: "pair" })).toBe(false);
    expect(canMarkDone({ autoKey: null })).toBe(true);
  });

  test("an edited list is cleaned before it is sent", () => {
    const out = cleanEdit([
      { id: null, phase: "before", title_he: "  לאשר כיבוד ", title_en: "", owner_id: null },
      { id: "x", phase: "after", title_he: "", title_en: "", owner_id: null },
      { id: "y", phase: "after", title_he: "", title_en: "Thank the speaker", owner_id: "m1" },
    ]);
    expect(out).toEqual([
      { id: null, phase: "before", title_he: "לאשר כיבוד", title_en: "לאשר כיבוד", owner_id: null },
      { id: "y", phase: "after", title_he: "Thank the speaker", title_en: "Thank the speaker", owner_id: "m1" },
    ]);
  });

  test("writes go through founders-only RPCs; reads touch only the tables they need", () => {
    const actions = src("src/app/[locale]/admin/checklist/actions.ts");
    expect(actions).not.toMatch(/\.from\(/);
    expect(actions.match(/await founderClient\(\)/g)?.length).toBe(3);
    expect([...actions.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]).sort()).toEqual(["checklist_mark", "checklist_reset_event", "checklist_save_event"]);
    // "Default for future sessions" is one atomic call (p_also_default), never two.
    expect(actions).toMatch(/p_also_default: scope === "default"/);
    const lib = src("src/lib/admin/checklist.ts");
    expect(lib).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
    expect([...new Set([...lib.matchAll(/\.from\("(\w+)"\)/g)].map((m) => m[1]))].sort()).toEqual([
      "checklist_template_steps",
      "event_checklist_steps",
      "event_checklists",
      "event_files",
      "pair_round_people",
      "pair_rounds",
    ]);
    expect([...lib.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1])).toEqual(["checklist_people"]);
    expect(src("src/lib/admin/checklist-rules.ts")).not.toMatch(/@supabase|server-only|\.from\(/);
  });

  test("founders and the owner only; the owner gets no buttons; editors don't see it", () => {
    for (const p of ["src/app/[locale]/admin/checklist/page.tsx", "src/app/[locale]/admin/checklist/[eventId]/page.tsx"]) {
      expect(src(p)).toMatch(/await requireFounder\([^)]*\{ owner: true \}\)/);
    }
    const screen = src("src/components/admin/checklist/checklist-screen.tsx");
    // Every write control sits behind `p.founder`; edit mode can only be opened by a founder.
    expect(screen).toMatch(/useState\(p\.founder && /);
    expect(screen).toMatch(/p\.founder && !editing \? \(\s*<button[^>]*onClick=\{\(\) => setEditing\(true\)\}/);
    expect(screen.match(/setEditing\(true\)/g)?.length).toBe(1);
    for (const id of ["tick", "mark-not-needed", "reset-steps"]) {
      const at = screen.indexOf(id === "mark-not-needed" ? '"mark-not-needed"' : `data-testid="${id}"`);
      expect(at, id).toBeGreaterThan(0);
      expect(screen.lastIndexOf("p.founder &&", at), id).toBeGreaterThan(0);
    }
    // The save choice: nothing preselected, Save disabled until a choice (approved mock checklist/save-choice).
    expect(screen).toMatch(/useState<EditScope \| null>\(null\)/);
    expect(screen).toMatch(/disabled=\{[^}]*!scope/);
    expect(src("src/app/[locale]/admin/checklist/[eventId]/page.tsx")).toMatch(/founder=\{founder\}/);
    // The menu shows it to the board (founders and the owner), never to the material or pAIr jobs.
    expect(src("src/app/[locale]/admin/menu.ts")).toMatch(/href: "\/admin\/checklist", key: "checklistTab", area: "board"/);
  });

  test("the setup guide is founders only and its state goes through the founder's own RPC", () => {
    const actions = src("src/app/[locale]/admin/guide-actions.ts");
    expect(actions).not.toMatch(/\.from\(/);
    // One founders-only helper, and every action goes through it.
    expect(actions.match(/await founderClient\(\)/g)?.length).toBe(1);
    expect(actions.match(/export async function/g)?.length).toBe(actions.match(/return set\(/g)?.length);
    expect([...new Set([...actions.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]))]).toEqual(["set_my_guide_progress"]);
    expect(src("src/app/[locale]/admin/home.tsx")).toMatch(/founder \? getGuide\(supabase\) : null/);
    expect(src("src/app/[locale]/admin/layout.tsx")).toMatch(/guide=\{access\.founder \? <GuideReopen/);
    expect(src("src/app/[locale]/admin/checklist/[eventId]/page.tsx")).toMatch(/guide=\{founder \? guideParam/);
  });
});
