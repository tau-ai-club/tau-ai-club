// Pre-session checklist + first-use guide checks: supabase/migrations/20261201120000_session_checklist.sql
// (DECISIONS 01.12). Run by scripts/check-db.mjs last, after scripts/rls-admin-access.mjs, whose personas
// it reuses: fay (a founder), admin (the site owner: reads the checklist, read-only), mia (material job),
// ed (role admin, no job), nim (a listed member), member, outsider, spoofed and guest; fox is made a
// founder again here (as the table owner).
//
// What must hold:
//   * founders and the site owner read the checklist; editors (mia, ed), members (nim, member),
//     outsiders, a spoofed JWT and guests read nothing (tables and RPCs);
//   * nobody writes the tables directly; every write is a founders-only RPC (the owner can't write);
//   * the default list is the 5 steps of 30.11, by text, with no owners;
//   * a session follows the default until a founder writes to it; checklist_save_event changes only
//     that session; checklist_save_template changes the default for sessions without their own list,
//     and a session that already started never changes;
//   * marks: 'done' only on manual steps, 'not_needed' on any, recorded with who; owners are founders
//     or admin-job holders; never an email in any answer;
//   * guide progress: each founder reads and writes only their own row; nobody else at all.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  member: { id: "00000000-0000-4000-8000-00000000000b", email: "member@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  spoofed: { id: "00000000-0000-4000-8000-00000000000f", email: "fay@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  fox: { id: "00000000-0000-4000-8000-0000000002f2", email: "fox@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  ed: { id: "00000000-0000-4000-8000-0000000002f4", email: "ed@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
};

export async function runChecklistChecks(db, check) {
  const as = async (who, sql, params = []) => {
    const claims = who === "guest" ? "" : JSON.stringify({ sub: P[who].id, email: P[who].email, role: "authenticated", aud: "authenticated" });
    await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
    await db.exec(`set role ${who === "guest" ? "anon" : "authenticated"}`);
    try {
      const res = await db.query(sql, params);
      return { rows: res.rows, affected: res.affectedRows ?? 0 };
    } catch (e) {
      return { error: e.message };
    } finally {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claims', '', false)");
    }
  };
  const L = (s) => `checklist: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const memberOf = async (email) => (await db.query("select member_id from public.member_emails where email = $1", [email])).rows[0]?.member_id;
  const ids = {};
  for (const who of ["fay", "fox", "mia", "ed", "nim", "admin"]) ids[who] = await memberOf(P[who].email);

  // Set-up as the table owner: fox a founder again, mia keeps the material job, three sessions.
  await db.query("insert into public.founders (member_id) values ($1) on conflict do nothing", [ids.fox]);
  await db.query("insert into public.admin_jobs (member_id, job) values ($1, 'material') on conflict do nothing", [ids.mia]);
  const cohort = (await db.query("select id from public.cohorts limit 1")).rows[0].id;
  const newEvent = async (slug, startsSql) =>
    (
      await db.query(
        `insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status)
         values ($1, $2, 'מפגש', 'Meetup', ${startsSql}, ${startsSql} + interval '2 hours', 'published') returning id`,
        [slug, cohort],
      )
    ).rows[0].id;
  const past = await newEvent("chk-past", "now() - interval '3 days'");
  const next = await newEvent("chk-next", "now() + interval '5 days'");
  const later = await newEvent("chk-later", "now() + interval '12 days'");
  // What the app shows: the session's own list, or the default while it has none.
  const view = async (ev) => {
    const own = (await db.query("select 1 from public.event_checklists where event_id = $1", [ev])).rows.length > 0;
    const rows = own
      ? (await db.query("select * from public.event_checklist_steps where event_id = $1 order by position", [ev])).rows
      : (await db.query("select * from public.checklist_template_steps order by position")).rows;
    return { own, rows };
  };
  const template = async () => (await db.query("select * from public.checklist_template_steps order by position")).rows;
  const asInput = (rows, ownerKey = "owner_id") =>
    rows.map((r) => ({ id: r.id, title_he: r.title_he, title_en: r.title_en, phase: r.phase, owner_id: r[ownerKey] ?? null }));
  const saveEvent = (who, ev, steps) => as(who, "select public.checklist_save_event($1, $2::jsonb)", [ev, JSON.stringify(steps)]);
  const saveTemplate = (who, steps) => as(who, "select public.checklist_save_template($1::jsonb)", [JSON.stringify(steps)]);

  // ---- the default list ------------------------------------------------------------------------
  const def = await template();
  check(def.length === 5, L(`the default list has the 5 steps of 30.11 (${def.length})`));
  check(def.every((r) => r.default_owner === null), L("the default steps have no owners (set in the app)"));
  check(def.map((r) => r.phase).join() === "before,before,before,after,after", L("3 steps before, 2 after"));
  check(def.map((r) => r.auto_key).join() === "luma_before,pair,material,summary,luma_after", L("each default step ticks from its data"));

  // ---- who reads -------------------------------------------------------------------------------
  const TABLES = ["checklist_template_steps", "event_checklists", "event_checklist_steps"];
  check((await as("fay", "select * from public.checklist_template_steps")).rows?.length === 5, L("a founder reads the default"));
  check((await as("admin", "select * from public.checklist_template_steps")).rows?.length === 5, L("the site owner reads the default"));
  for (const who of ["fay", "admin"]) check(ok(await as(who, "select * from public.checklist_people()")), L(`${who} lists the checklist people`));
  for (const who of ["mia", "ed", "nim", "member", "outsider", "spoofed", "guest"]) {
    for (const t of [...TABLES, "founder_guide_progress"]) check(none(await as(who, `select * from public.${t}`)), L(`${who} reads no ${t}`));
    check(err(await as(who, "select * from public.checklist_people()")), L(`${who} can't list the checklist people`));
  }

  // ---- nobody writes directly; the owner and non-founders can't use the RPCs -----------------------
  for (const who of ["fay", "admin", "mia", "nim"]) {
    check(denied(await as(who, "insert into public.checklist_template_steps (position, phase, title_he) values (9, 'before', 'x')")), L(`${who} can't insert a default step directly`));
    check(denied(await as(who, "update public.checklist_template_steps set title_he = 'x'")), L(`${who} can't edit the default directly`));
    check(denied(await as(who, "delete from public.checklist_template_steps")), L(`${who} can't delete the default directly`));
    check(denied(await as(who, "insert into public.event_checklists (event_id) values ($1)", [next])), L(`${who} can't add a session list directly`));
    check(denied(await as(who, "insert into public.founder_guide_progress (member_id, guide, status) values ($1, 'x', 'done')", [ids.fay])), L(`${who} can't write guide progress directly`));
  }
  for (const who of ["admin", "mia", "ed", "nim", "member", "outsider", "spoofed", "guest"]) {
    check(err(await as(who, "select public.checklist_mark($1, null, $2, 'not_needed')", [next, def[0].id])), L(`${who} can't mark a step`));
    check(err(await saveEvent(who, next, asInput(def, "default_owner"))), L(`${who} can't save a session's list`));
    check(err(await saveTemplate(who, asInput(def, "default_owner"))), L(`${who} can't save the default`));
    check(err(await as(who, "select public.checklist_reset_event($1)", [next])), L(`${who} can't reset a session`));
    check(err(await as(who, "select public.set_my_guide_progress('manage', 'done')")), L(`${who} can't save guide progress`));
  }
  check((await db.query("select count(*)::int as n from public.event_checklists")).rows[0].n === 0, L("none of those refused calls left a session list behind"));
  check((await template()).map((r) => r.title_he).join() === def.map((r) => r.title_he).join(), L("nor changed the default"));

  // ---- marks -------------------------------------------------------------------------------------
  check(!(await view(next)).own, L("an untouched session follows the default"));
  const m1 = await as("fay", "select public.checklist_mark($1, null, $2, 'not_needed') as id", [next, def[1].id]);
  check(ok(m1), L(`a founder marks a default step 'not needed' by its default id (${m1.error ?? "ok"})`));
  let v = await view(next);
  const pairStep = v.rows.find((r) => r.template_step_id === def[1].id);
  check(v.own && v.rows.length === 5 && pairStep?.mark === "not_needed" && pairStep.marked_by === ids.fay && pairStep.marked_at, L("the session now has its own list, with the mark and who"));
  check(err(await as("fay", "select public.checklist_mark($1, $2, null, 'done')", [next, pairStep.id])), L("an auto step can't be marked 'done' by hand"));
  check(ok(await as("fox", "select public.checklist_mark($1, $2, null, null)", [next, pairStep.id])), L("another founder clears a mark by the session step's id"));
  v = await view(next);
  check(v.rows.find((r) => r.id === pairStep.id).marked_by === null, L("cleared: no mark, no who"));
  check(err(await as("fay", "select public.checklist_mark($1, null, $2, 'not_needed')", [next, "00000000-0000-4000-8000-000000000999"])), L("an unknown step is refused"));
  check(err(await as("fay", "select public.checklist_mark($1, null, $2, 'maybe')", [next, def[0].id])), L("an unknown mark is refused"));
  check(err(await as("fay", "select public.checklist_mark($1, null, $2, 'not_needed')", ["00000000-0000-4000-8000-000000000998", def[0].id])), L("an unknown session is refused"));

  // ---- checklist_save_event: only this session ----------------------------------------------------
  v = await view(next);
  const evSteps = asInput(v.rows).reverse();
  evSteps.push({ id: null, title_he: " להזמין חדר ", title_en: "Book the room", phase: "before", owner_id: ids.fox });
  evSteps.push({ id: null, title_he: "מפתחות", title_en: null, phase: "after", owner_id: ids.mia });
  const se = await saveEvent("fay", next, evSteps);
  check(ok(se), L(`a founder reorders a session and adds two steps (${se.error ?? "ok"})`));
  v = await view(next);
  check(v.rows.length === 7 && v.rows[0].auto_key === "luma_after" && v.rows[5].title_he === "להזמין חדר", L("the new order holds; names are trimmed"));
  check(v.rows[5].auto_key === null && v.rows[5].template_step_id === null, L("a new step is manual and belongs to this session only"));
  check((await view(later)).rows.length === 5 && (await template()).length === 5, L("another session and the default don't change"));
  const manual = v.rows[5];
  check(ok(await as("fay", "select public.checklist_mark($1, $2, null, 'done')", [next, manual.id])), L("a manual step can be marked 'done'"));
  const tampered = asInput(v.rows).map((s) => ({ ...s, auto_key: "pair" }));
  check(ok(await saveEvent("fay", next, tampered)), L("a save that sends auto_key goes through"));
  v = await view(next);
  const kept = v.rows.find((r) => r.id === manual.id);
  check(kept.auto_key === null && kept.mark === "done", L("but auto_key is never taken from the client, and marks are kept"));
  check(ok(await saveEvent("fay", next, asInput(v.rows).filter((s) => s.id !== manual.id))), L("a step left out of a save..."));
  check(!(await view(next)).rows.some((r) => r.id === manual.id), L("...is removed"));
  v = await view(next);
  const base = asInput(v.rows);
  check(err(await saveEvent("fay", next, [...base, base[0]])), L("a step listed twice is refused"));
  check(err(await saveEvent("fay", next, [...base, { id: null, title_he: " ", title_en: "", phase: "before" }])), L("a step with no name is refused"));
  check(err(await saveEvent("fay", next, [...base, { id: null, title_he: "x".repeat(121), phase: "before" }])), L("a name over 120 characters is refused"));
  check(err(await saveEvent("fay", next, [...base, { id: null, title_he: "x", phase: "during" }])), L("an unknown phase is refused"));
  check(err(await saveEvent("fay", next, [...base, { id: null, title_he: "x", phase: "before", owner_id: ids.nim }])), L("an owner who isn't a founder or job holder is refused"));
  check(err(await saveEvent("fay", next, [...base, { id: null, title_he: "x", phase: "before", owner_id: ids.ed }])), L("nor an editor with no job"));
  check(err(await saveEvent("fay", next, [...base, { id: "00000000-0000-4000-8000-000000000997", title_he: "x", phase: "before" }])), L("a step from elsewhere is refused"));
  check(err(await saveEvent("fay", next, Array.from({ length: 31 }, (_, i) => ({ id: null, title_he: `s${i}`, phase: "before" })))), L("more than 30 steps are refused"));
  check(err(await saveEvent("fay", next, { not: "a list" })), L("a save that isn't a list is refused"));
  check((await view(next)).rows.length === base.length, L("refused saves change nothing (atomic)"));
  check(ok(await saveEvent("fay", later, [])), L("a founder can empty a session's list"));
  const emptied = await view(later);
  check(emptied.own && emptied.rows.length === 0, L("an emptied session stays empty (it doesn't fall back to the default)"));

  // ---- checklist_save_template: future sessions; a started session never changes ------------------
  const future = await newEvent("chk-future", "now() + interval '20 days'");
  const pastBefore = (await view(past)).rows.map((r) => r.title_he).join();
  const nextBefore = (await view(next)).rows.map((r) => r.title_he).join();
  const tpl = asInput(await template(), "default_owner");
  tpl[0] = { ...tpl[0], title_he: "רשימת לומה יוצאה", owner_id: ids.fay };
  tpl.push({ id: null, title_he: "להודות למרצה", title_en: "Thank the speaker", phase: "after", owner_id: null });
  const st = await saveTemplate("fay", tpl);
  check(ok(st), L(`a founder saves the default (${st.error ?? "ok"})`));
  const t2 = await template();
  check(t2.length === 6 && t2[0].title_he === "רשימת לומה יוצאה" && t2[0].default_owner === ids.fay && t2[0].auto_key === "luma_before", L("the default has the change; auto_key kept"));
  check(!(await view(future)).own && (await view(future)).rows.length === 6, L("a future session without its own list follows it"));
  check((await view(past)).own && (await view(past)).rows.map((r) => r.title_he).join() === pastBefore, L("a session that already started kept its old list"));
  check((await view(next)).rows.map((r) => r.title_he).join() === nextBefore, L("a session with its own list keeps it"));
  check(err(await saveTemplate("fay", [...asInput(t2, "default_owner"), { id: (await view(next)).rows[0].id, title_he: "x", phase: "before" }])), L("a session step's id isn't a default step"));
  check(err(await saveTemplate("fay", [{ id: null, title_he: "x", phase: "before", owner_id: ids.nim }])), L("a default owner must be a founder or job holder"));
  check((await template()).length === 6, L("refused default saves change nothing"));
  check(ok(await saveTemplate("fay", asInput(t2, "default_owner").filter((s) => s.title_en !== "Thank the speaker"))), L("a founder removes a default step"));
  check((await template()).length === 5 && (await view(future)).rows.length === 5, L("future sessions lose it"));

  // ---- p_also_default: this session and the default, in one transaction ---------------------------
  const pastBefore2 = (await view(past)).rows.map((r) => r.title_he).join();
  const both = asInput((await view(next)).rows);
  both.shift();
  both.push({ id: null, title_he: "לשלוח תודה", title_en: "Send thanks", phase: "after", owner_id: ids.fox });
  const bad = [...both, { id: null, title_he: "x", phase: "before", owner_id: ids.nim }];
  const tplBefore = (await template()).map((r) => r.id).join();
  check(err(await as("fay", "select public.checklist_save_event($1, $2::jsonb, true)", [next, JSON.stringify(bad)])), L("a refused 'session and default' save..."));
  check((await template()).map((r) => r.id).join() === tplBefore && (await view(next)).rows.length === base.length, L("...changes neither the session nor the default"));
  const sb = await as("fay", "select public.checklist_save_event($1, $2::jsonb, true)", [next, JSON.stringify(both)]);
  check(ok(sb), L(`a founder saves a session and the default together (${sb.error ?? "ok"})`));
  const nv = (await view(next)).rows;
  const t3 = await template();
  check(t3.length === nv.length && t3.every((t, i) => t.title_he === nv[i].title_he && t.id === nv[i].template_step_id), L("the default now matches the session, step for step, linked"));
  check(t3.some((t) => t.title_en === "Send thanks" && t.default_owner === ids.fox && t.auto_key === null), L("a step added here is added to the default, with its owner"));
  check((await view(future)).rows.map((r) => r.title_he).join() === nv.map((r) => r.title_he).join(), L("future sessions follow it"));
  check((await view(past)).rows.map((r) => r.title_he).join() === pastBefore2, L("a session that already started keeps its list"));

  // Reset: back to the default.
  check(ok(await as("fox", "select public.checklist_reset_event($1)", [later])), L("a founder resets a session to the default"));
  check(!(await view(later)).own, L("it follows the default again"));
  for (const t of TABLES) check(!none(await as("admin", `select * from public.${t}`)), L(`the site owner reads ${t} (read-only)`));

  // ---- people: founders, job holders, anyone on a step; names only --------------------------------
  const ppl = await as("fay", "select * from public.checklist_people()");
  const byId = Object.fromEntries((ppl.rows ?? []).map((r) => [r.member_id, r]));
  check(Boolean(byId[ids.fay]?.is_founder && byId[ids.mia]?.jobs?.includes("material") && !byId[ids.nim] && !byId[ids.ed]), L(`checklist people: founders and job holders, not other members or job-less editors (${ppl.error ?? "ok"})`));
  check(!JSON.stringify(ppl.rows ?? []).includes("@"), L("checklist people carry names, never an email"));

  // ---- the first-use guide: own row only -----------------------------------------------------------
  check(ok(await as("fay", "select public.set_my_guide_progress('manage', 'skipped')")), L("a founder skips the guide"));
  check(ok(await as("fay", "select public.set_my_guide_progress('manage', 'done')")), L("and later finishes it"));
  check(ok(await as("fox", "select public.set_my_guide_progress('manage', 'skipped')")), L("another founder skips it"));
  const mine = await as("fay", "select * from public.founder_guide_progress");
  check(mine.rows?.length === 1 && mine.rows[0].status === "done" && mine.rows[0].member_id === ids.fay, L("a founder reads only their own progress"));
  check(none(await as("admin", "select * from public.founder_guide_progress")), L("the site owner reads no one's guide progress"));
  check(err(await as("fay", "select public.set_my_guide_progress('manage', 'maybe')")), L("an unknown status is refused"));
  check(err(await as("fay", "select public.set_my_guide_progress('Bad Guide!', 'done')")), L("an odd guide name is refused"));
  check(ok(await as("fay", "select public.set_my_guide_progress('manage', null)")), L("a founder opens the guide again (forgets the progress)"));
  check(none(await as("fay", "select * from public.founder_guide_progress")), L("their row is gone"));
  check((await db.query("select count(*)::int as n from public.founder_guide_progress")).rows[0].n === 1, L("another founder's row stays"));
}
