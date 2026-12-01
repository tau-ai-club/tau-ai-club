// Pre-session checklist checks: supabase/migrations/20261201120000_session_checklist.sql (DECISIONS 01.12).
// Run by scripts/check-db.mjs last, after scripts/rls-admin-access.mjs, whose personas it reuses:
// fay (a founder), admin (the site owner: reads, read-only), mia (material job), ed (role admin, no
// job), member, outsider, spoofed and guest; fox is made a founder again here (as the table owner).
//
// What must hold:
//   * founders and the site owner read the checklist; editors (mia, ed), members (nim, member), outsiders, a spoofed JWT and
//     guests read nothing (tables and RPCs);
//   * nobody writes the tables directly; every write is a founders-only RPC (the owner can't write);
//   * the default list is the 5 steps of 30.11, by text, with no owners;
//   * a session follows the default until a founder writes to it; scope 'event' changes only that
//     session, scope 'default' changes the default (future sessions) and this session's own list;
//     a session that already started never changes when the default does;
//   * auto steps tick from the data; a manual mark wins; 'after' steps are due at 00:00 Israel time
//     the day after; an owner is a founder or an admin-job holder; never an email in any answer.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  member: { id: "00000000-0000-4000-8000-00000000000b", email: "member@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  spoofed: { id: "00000000-0000-4000-8000-00000000000f", email: "fay@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  fox: { id: "00000000-0000-4000-8000-0000000002f2", email: "fox@club.test" },
  ed: { id: "00000000-0000-4000-8000-0000000002f4", email: "ed@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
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

  // Set-up as the table owner: fox a founder again, mia keeps the material job, two sessions.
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
  const list = async (who, ev) => (await as(who, "select * from public.checklist_for_event($1)", [ev])).rows ?? [];
  const titles = (rows) => rows.map((r) => r.title).join(" | ");

  // ---- who reads -------------------------------------------------------------------------------
  const TABLES = ["checklist_default_steps", "event_checklists", "event_checklist_steps"];
  const def = await as("fay", "select * from public.checklist_default()");
  check(ok(def) && def.rows.length === 5, L(`the default list has the 5 steps of 30.11 (${def.error ?? def.rows.length})`));
  check(ok(def) && def.rows.every((r) => r.owner_id === null), L("the default steps have no owners (set in the app)"));
  check(ok(def) && def.rows.map((r) => r.phase).join() === "before,before,before,after,after", L("3 steps before, 2 after"));
  check(ok(await as("admin", "select * from public.checklist_default()")), L("the site owner reads the default"));
  check((await list("admin", next)).length === 5, L("the site owner reads a session's checklist"));
  for (const who of ["mia", "ed", "nim", "member", "outsider", "spoofed", "guest"]) {
    for (const t of TABLES) check(none(await as(who, `select * from public.${t}`)), L(`${who} reads no ${t}`));
    for (const fn of [`checklist_for_event('${next}')`, "checklist_default()", "checklist_owner_choices()"]) {
      check(err(await as(who, `select * from public.${fn}`)), L(`${who} can't call ${fn.split("(")[0]}`));
    }
  }

  // ---- nobody writes directly; the owner and non-founders can't use the RPCs -----------------------
  for (const who of ["fay", "admin", "mia", "member"]) {
    check(denied(await as(who, "insert into public.checklist_default_steps (position, phase, title) values (9, 'before', 'x')")), L(`${who} can't insert a default step directly`));
    check(denied(await as(who, "update public.checklist_default_steps set title = 'x'")), L(`${who} can't edit the default directly`));
    check(denied(await as(who, "delete from public.checklist_default_steps")), L(`${who} can't delete the default directly`));
    check(denied(await as(who, "insert into public.event_checklists (event_id) values ($1)", [next])), L(`${who} can't add a session list directly`));
  }
  const firstStep = def.rows[0].step_id;
  for (const who of ["admin", "mia", "ed", "nim", "member", "outsider", "spoofed", "guest"]) {
    check(err(await as(who, "select public.checklist_set_state($1, $2, 'done')", [next, firstStep])), L(`${who} can't tick a step`));
    check(err(await as(who, "select public.checklist_add_step($1, 'x', 'before', null, 'event')", [next])), L(`${who} can't add a step`));
    check(err(await as(who, "select public.checklist_update_step(null, $1, 'x', 'before', null, 'default')", [firstStep])), L(`${who} can't rename a step`));
    check(err(await as(who, "select public.checklist_remove_step(null, $1, 'default')", [firstStep])), L(`${who} can't remove a step`));
    check(err(await as(who, "select public.checklist_reset_event($1)", [next])), L(`${who} can't reset a session`));
  }
  check((await db.query("select count(*)::int as n from public.event_checklists")).rows[0].n === 0, L("none of those refused calls left a session list behind"));

  // ---- a session follows the default until a founder writes to it --------------------------------
  let n = await list("fay", next);
  check(n.length === 5 && n.every((r) => !r.customized && r.state === "open"), L("an untouched session shows the default, all open"));
  check(n.every((r) => !JSON.stringify(r).includes("@")), L("no email in a checklist row"));

  // Ticks: by the default step's id; the session then has its own list.
  check(ok(await as("fay", "select public.checklist_set_state($1, $2, 'not_needed')", [next, firstStep])), L("a founder marks a step 'not needed'"));
  n = await list("fay", next);
  check(n[0].state === "not_needed" && n[0].done_source === "manual" && n[0].done_by === ids.fay && n[0].customized, L("the mark is recorded with who"));
  check(ok(await as("fox", "select public.checklist_set_state($1, $2, 'open')", [next, n[0].step_id])), L("another founder re-opens it by the session step's id"));
  n = await list("fay", next);
  check(n[0].state === "open" && n[0].done_by === null && n[0].done_at === null, L("re-opened: no mark, no who"));
  check(err(await as("fay", "select public.checklist_set_state($1, $2, 'done')", [next, "00000000-0000-4000-8000-000000000999"])), L("an unknown step is refused"));

  // Scope 'event': only this session.
  const added = await as("fay", "select public.checklist_add_step($1, ' Book the room ', 'before', $2, 'event') as id", [next, ids.fox]);
  check(ok(added), L(`a founder adds a step to one session (${added.error ?? "ok"})`));
  n = await list("fay", next);
  check(n.length === 6 && n[5].title === "Book the room" && n[5].owner_name, L("it's at the end, trimmed, with its owner's name"));
  check((await list("fay", later)).length === 5, L("another session doesn't get it"));
  check((await as("fay", "select * from public.checklist_default()")).rows.length === 5, L("nor does the default"));
  check(err(await as("fay", "select public.checklist_add_step($1, 'x', 'before', $2, 'event')", [next, ids.nim])), L("an owner who isn't a founder or job holder is refused"));
  check(ok(await as("fay", "select public.checklist_add_step($1, 'Room keys', 'after', $2, 'event')", [next, ids.mia])), L("a job holder (material) can own a step"));
  check(err(await as("fay", "select public.checklist_add_step($1, '   ', 'before', null, 'event')", [next])), L("an empty name is refused"));
  check(err(await as("fay", "select public.checklist_add_step($1, $2, 'before', null, 'event')", [next, "x".repeat(121)])), L("a name over 120 characters is refused"));
  check(err(await as("fay", "select public.checklist_add_step($1, 'x', 'before', null, 'both')", [next])), L("an unknown scope is refused"));
  check(err(await as("fay", "select public.checklist_add_step(null, 'x', 'before', null, 'event')")), L("scope 'event' needs a session"));

  // Reorder one session: every step exactly once.
  n = await list("fay", next);
  const rev = n.map((r) => r.step_id).reverse();
  check(ok(await as("fay", "select public.checklist_reorder($1, $2, 'event')", [next, rev])), L("a founder reorders a session"));
  check((await list("fay", next))[0].title === "Room keys", L("the new order holds"));
  check(err(await as("fay", "select public.checklist_reorder($1, $2, 'event')", [next, rev.slice(1)])), L("a reorder missing a step is refused"));
  check(err(await as("fay", "select public.checklist_reorder($1, $2, 'event')", [next, [...rev.slice(1), rev[1]]])), L("a reorder with a step twice is refused"));

  // ---- scope 'default': future sessions + this session's own list; started sessions keep theirs ------
  const pastBefore = titles(await list("fay", past));
  const ren = await as("fay", "select public.checklist_update_step($1, $2, 'Luma list exported', 'before', $3, 'default')", [next, firstStep, ids.fay]);
  check(ok(ren), L(`a founder renames a default step (${ren.error ?? "ok"})`));
  check((await as("fay", "select * from public.checklist_default()")).rows.some((r) => r.title === "Luma list exported" && r.owner_id === ids.fay), L("the default has the new name and owner"));
  check((await list("fay", later)).some((r) => r.title === "Luma list exported"), L("an untouched future session follows the default"));
  check((await list("fay", next)).some((r) => r.title === "Luma list exported"), L("this session's own list gets it too"));
  check(titles(await list("fay", past)) === pastBefore, L("a session that already started keeps its list"));
  check((await list("fay", past)).every((r) => r.customized), L("(it got its own copy before the change)"));

  const addDef = await as("fay", "select public.checklist_add_step($1, 'Thank the speaker', 'after', null, 'default') as id", [next]);
  check(ok(addDef), L("a founder adds a default step"));
  check((await list("fay", later)).length === 6 && (await list("fay", next)).some((r) => r.title === "Thank the speaker"), L("future sessions and this session get it"));
  check((await list("fay", past)).length === 5, L("the started session doesn't"));
  const evOnly = (await list("fay", next)).find((r) => r.title === "Book the room").step_id;
  check(err(await as("fay", "select public.checklist_update_step($1, $2, 'x', 'before', null, 'default')", [next, evOnly])), L("a session-only step can't be edited as a default step"));

  const defIds = (await as("fay", "select * from public.checklist_default()")).rows.map((r) => r.step_id);
  check(ok(await as("fay", "select public.checklist_reorder($1, $2, 'default')", [next, [...defIds].reverse()])), L("a founder reorders the default"));
  check((await as("fay", "select * from public.checklist_default()")).rows[0].title === "Thank the speaker", L("the default's new order holds"));
  n = await list("fay", next);
  check(n.find((r) => r.title === "Book the room") && n[0].title !== "Book the room", L("this session's own steps keep their places"));
  check(ok(await as("fay", "select public.checklist_remove_step($1, $2, 'default')", [next, addDef.rows[0].id])), L("a founder removes a default step"));
  check(!(await list("fay", next)).some((r) => r.title === "Thank the speaker") && (await list("fay", later)).length === 5, L("gone from the default and this session"));
  check(ok(await as("fay", "select public.checklist_remove_step($1, $2, 'event')", [next, evOnly])), L("a founder removes a session-only step"));

  for (const t of TABLES) check(!none(await as("admin", `select * from public.${t}`)), L(`the owner reads (read-only) ${t}`));

  // Reset: back to the default.
  check(ok(await as("fox", "select public.checklist_reset_event($1)", [next])), L("a founder resets a session to the default"));
  check((await list("fay", next)).every((r) => !r.customized), L("it follows the default again"));

  // ---- auto steps, manual marks and due times ----------------------------------------------------
  await db.query(
    `insert into public.attendance_imports (event_id, rows_total, guests_registered, guests_checked_in) values ($1, 10, 0, 0)`,
    [later],
  );
  n = await list("fay", later);
  const luma = n.find((r) => r.auto === "luma_before");
  check(luma?.state === "done" && luma.done_source === "data" && luma.done_at, L(`the Luma step ticks itself from the import (${luma?.state})`));
  check(n.find((r) => r.auto === "pair")?.state === "open", L("the pAIr step stays open with no published round"));
  const pairStep = n.find((r) => r.auto === "pair").step_id;
  check(ok(await as("fay", "select public.checklist_set_state($1, $2, 'not_needed')", [later, pairStep])), L("a founder marks pAIr not needed"));
  check((await list("fay", later)).find((r) => r.auto === "pair").done_source === "manual", L("the manual mark wins"));
  const after = n.find((r) => r.phase === "after");
  const ev = (await db.query("select starts_at, ends_at from public.events where id = $1", [later])).rows[0];
  const dueBefore = n.find((r) => r.phase === "before").due_at;
  check(new Date(dueBefore).getTime() === new Date(ev.starts_at).getTime(), L("a 'before' step is due at the start"));
  const dueAfter = new Date(after.due_at);
  const israel = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(dueAfter);
  check(israel === "00:00" && dueAfter > new Date(ev.ends_at) && dueAfter - new Date(ev.ends_at) < 24 * 3600e3, L(`an 'after' step is due at 00:00 Israel time the day after (${israel})`));

  // ---- owner choices: names only ----------------------------------------------------------------
  const ch = await as("fay", "select * from public.checklist_owner_choices()");
  const chIds = (ch.rows ?? []).map((r) => r.member_id);
  check(ok(ch) && chIds.includes(ids.fay) && chIds.includes(ids.mia) && !chIds.includes(ids.nim) && !chIds.includes(ids.ed), L("owner choices: founders and job holders only"));
  check(!JSON.stringify(ch.rows ?? []).includes("@"), L("owner choices carry names, never an email"));
}
