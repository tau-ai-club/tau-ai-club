// The 'attendance' admin job: supabase/migrations/20261202120000_attendance_job.sql (DECISIONS 02.12).
// Run by scripts/check-db.mjs last, reusing earlier personas: fay (a founder), admin (the site owner),
// mia (material job), nim (a listed member), outsider, guest; plus ava, a fresh plain member who gets
// the attendance job from a founder here.
//
// What must hold:
//   * nobody hands the job out through admin_set_job (it refuses 'attendance', on and off; the editor changes
//     only through SQL, as in the prod snippet, security S1 13.12);
//   * the holder reads every event, all attendance rows and import summaries, and active members'
//     names; runs the Luma import (preview and save); links an unmatched Luma address to a member
//     (refused if it's another member's mailbox) and undoes only their own links;
//   * the holder gets nothing else: no emails (member_emails, member_luma_emails), no
//     admin_email_owner, no founders' board, checklist, jobs, contacts, pAIr or material, no direct
//     writes; and nothing at all once the job is taken back;
//   * other jobs, members, outsiders and guests can't use any of it.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
  ava: { id: "00000000-0000-4000-8000-0000000005a1", email: "ava.luma@club.test", name: "Ava Attendance" },
};

export async function runAttendanceJobChecks(db, check) {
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
  const L = (s) => `attendance-job: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const memberOf = async (email) => (await db.query("select member_id from public.member_emails where email = $1", [email])).rows[0]?.member_id;

  // Ava: a plain listed member.
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [P.ava.id, P.ava.email]);
  const ava = (
    await db.query(
      `with m as (insert into public.members (full_name) values ($1) returning id)
       insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m returning member_id`,
      [P.ava.name, P.ava.email],
    )
  ).rows[0].member_id;
  const nim = await memberOf(P.nim.email);
  const cohort = (await db.query("select id from public.cohorts limit 1")).rows[0].id;
  const draft = (
    await db.query(
      `insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status)
       values ('att-job-draft', $1, 'טיוטה', 'Draft', now() + interval '2 days', now() + interval '2 days 2 hours', 'draft') returning id`,
      [cohort],
    )
  ).rows[0].id;
  const rows = JSON.stringify([
    { email: P.nim.email, going: true },
    { email: "stranger@luma.test", going: true },
  ]);
  const IMPORT = "select public.admin_import_attendance($1, $2::jsonb, $3) as r";
  const CLOSED = ["member_emails", "member_luma_emails", "admin_jobs", "founders", "founder_tasks", "checklist_template_steps", "event_checklist_steps", "member_contacts", "pair_rounds", "speaker_contacts"];

  // ---- before the job: a plain member -----------------------------------------------------------
  check(none(await as("ava", "select * from public.events where id = $1", [draft])), L("before the job: ava sees no draft event"));
  check(err(await as("ava", IMPORT, [draft, rows, false])), L("before the job: ava can't run the import"));
  check(!(await as("ava", "select * from public.my_admin_access()")).rows?.[0]?.attendance, L("before the job: my_admin_access says no"));

  // ---- handing out the job ------------------------------------------------------------------------
  for (const who of ["ava", "mia", "nim", "outsider", "guest"]) {
    check(err(await as(who, "select public.admin_set_job($1, 'attendance', true)", [ava])), L(`${who} can't hand out the job`));
  }
  check(denied(await as("ava", "insert into public.admin_jobs (member_id, job) values ($1, 'attendance')", [ava])), L("ava can't give herself the job directly"));
  // S1 (13.12): founders and the owner can't hand it out either, on or off; the editor changes only through SQL.
  for (const who of ["fay", "admin"]) {
    check(err(await as(who, "select public.admin_set_job($1, 'attendance', true)", [ava])), L(`${who} can't give the attendance job (SQL only)`));
    check(err(await as(who, "select public.admin_set_job($1, 'attendance', false)", [ava])), L(`${who} can't take the attendance job away (SQL only)`));
  }
  check(ok(await as("fay", "select public.admin_set_job($1, 'pair', true)", [ava])) && ok(await as("fay", "select public.admin_set_job($1, 'pair', false)", [ava])), L("other jobs are still handed out and taken back by a founder"));
  await db.query("insert into public.admin_jobs (member_id, job) values ($1, 'attendance')", [ava]); // what the prod SQL snippet does

  // ---- what the holder gets -----------------------------------------------------------------------
  const acc = (await as("ava", "select * from public.my_admin_access()")).rows?.[0] ?? {};
  check(acc.attendance === true && acc.attendance_edit === true && !acc.full_access && !acc.material && !acc.pair && !acc.founder && !acc.board, L("my_admin_access: attendance only"));
  check(!none(await as("ava", "select id from public.events where id = $1", [draft])), L("reads every event, drafts too"));
  const mem = await as("ava", "select * from public.members");
  check(ok(mem) && mem.rows.some((r) => r.id === nim) && !JSON.stringify(mem.rows).includes("@"), L("reads active members' names, no emails"));
  check(ok(await as("ava", "select * from public.attendance")) && ok(await as("ava", "select * from public.attendance_imports")), L("reads attendance and import summaries"));
  const prev = await as("ava", IMPORT, [draft, rows, false]);
  const pr = prev.rows?.[0]?.r;
  check(ok(prev) && pr.members.some((m) => m.member_id === nim) && pr.unmatched.includes("stranger@luma.test"), L(`previews a Luma import (${prev.error ?? "ok"})`));
  check(ok(await as("ava", IMPORT, [draft, rows, true])), L("saves a Luma import"));
  check((await as("ava", "select * from public.attendance where event_id = $1", [draft])).rows?.some((r) => r.member_id === nim), L("the import is saved"));

  // Linking an unmatched Luma address.
  check(ok(await as("ava", "select public.attendance_link_luma_email($1, $2)", ["stranger@luma.test", nim])), L("links an unmatched Luma address to a member"));
  check(ok(await as("ava", "select public.attendance_link_luma_email($1, $2)", ["Stranger@Luma.test", nim])), L("linking it again to the same member is a no-op"));
  check(err(await as("ava", "select public.attendance_link_luma_email($1, $2)", [P.fay.email, nim])), L("another member's sign-in address is refused"));
  check(err(await as("ava", "select public.attendance_link_luma_email($1, $2)", ["stranger@luma.test", ava])), L("an address already linked to someone else is refused"));
  check(err(await as("ava", "select public.attendance_link_luma_email($1, $2)", ["not-an-email", nim])), L("a non-address is refused"));
  check(err(await as("ava", "select public.attendance_link_luma_email($1, $2)", ["x@luma.test", "00000000-0000-4000-8000-000000000999"])), L("an unknown member is refused"));
  await db.query("insert into public.member_luma_emails (email, member_id, linked_by) values ('fayside@luma.test', $1, null)", [nim]);
  check((await as("ava", "select public.attendance_unlink_luma_email('fayside@luma.test') as r")).rows?.[0]?.r === false, L("can't undo a link someone else made"));
  check((await as("ava", "select public.attendance_unlink_luma_email('stranger@luma.test') as r")).rows?.[0]?.r === true, L("undoes a link they made"));
  check((await db.query("select count(*)::int as n from public.member_luma_emails where email = 'fayside@luma.test'")).rows[0].n === 1, L("(the other link is still there)"));

  // ---- manual marks (DECISIONS 14.12, 20261214120000_attendance_manual.sql) ---------------------------------
  {
    const past = (
      await db.query(
        `insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status)
         values ('att-manual-past', $1, 'עבר', 'Past', now() - interval '4 days', now() - interval '4 days' + interval '2 hours', 'published') returning id`,
        [cohort],
      )
    ).rows[0].id;
    const fayId = await memberOf(P.fay.email);
    const file1 = JSON.stringify([{ email: P.nim.email, going: true, checked_in: true, checked_in_at: "2026-12-01T18:00:00Z" }]);
    const file2 = JSON.stringify([{ email: P.nim.email, going: true }]); // nim registered, did not check in
    const SET = "select public.attendance_set_manual($1, $2, $3)";
    const RESET = "select public.attendance_reset_manual($1, $2) as r";
    const eff = async (m) => (await db.query("select status, source, checked_in_at from public.attendance where event_id = $1 and member_id = $2", [past, m])).rows[0];
    const man = async (m) => (await db.query("select status, file_status, set_by from public.attendance_manual where event_id = $1 and member_id = $2", [past, m])).rows[0];
    const M = (s2) => L(`manual: ${s2}`);

    check(ok(await as("ava", IMPORT, [past, file1, true])), M("the editor uploads the file"));
    check((await eff(nim))?.status === "checked_in" && (await eff(nim))?.source === "luma_csv", M("the file says nim came"));

    // The editor marks by hand.
    check(ok(await as("ava", SET, [past, nim, "no_show"])), M("the editor marks nim 'didn't come'"));
    check((await eff(nim))?.status === "no_show" && (await eff(nim))?.checked_in_at === null && (await eff(nim))?.source === "manual", M("the grid's row now says didn't come"));
    check((await man(nim))?.status === "no_show" && (await man(nim))?.file_status === "checked_in", M("the mark remembers what the file said"));
    check(ok(await as("ava", SET, [past, fayId, "checked_in"])), M("the editor adds someone the file missed (came)"));
    check((await eff(fayId))?.status === "checked_in" && (await eff(fayId))?.checked_in_at !== null && (await man(fayId))?.file_status === null, M("the added member shows as came, the file had nothing"));

    // A re-upload keeps the marks.
    check(ok(await as("ava", IMPORT, [past, file1, true])), M("the same file is uploaded again"));
    check((await eff(nim))?.status === "no_show" && (await eff(fayId))?.status === "checked_in", M("a re-upload keeps both manual marks"));
    check(ok(await as("ava", IMPORT, [past, file2, true])), M("a different file is uploaded"));
    check((await eff(nim))?.status === "no_show" && (await man(nim))?.file_status === "no_show", M("the mark still stands and the file snapshot is refreshed (registered, did not check in)"));
    check(ok(await as("ava", IMPORT, [past, file1, true])), M("the first file again"));
    check((await man(nim))?.file_status === "checked_in", M("snapshot follows the newest file"));

    // Back to the file's value.
    check((await as("ava", RESET, [past, nim])).rows?.[0]?.r === true, M("return nim to the file's value"));
    check((await eff(nim))?.status === "checked_in" && (await eff(nim))?.source === "luma_csv" && (await man(nim)) === undefined, M("nim is back to came, from the file, no longer manual"));
    check((await as("ava", RESET, [past, nim])).rows?.[0]?.r === false, M("returning again does nothing"));
    check(ok(await as("ava", SET, [past, fayId, "not_registered"])) && (await eff(fayId)) === undefined, M("'not registered' removes the row"));
    check((await as("ava", RESET, [past, fayId])).rows?.[0]?.r === true && (await eff(fayId)) === undefined, M("returning a member the file never had leaves no row"));

    // A future event and bad input are refused.
    check(err(await as("ava", SET, [draft, nim, "checked_in"])), M("an event that has not started can't be marked"));
    check(err(await as("ava", SET, [past, nim, "registered"])), M("only came, didn't come, not registered"));
    check(err(await as("ava", SET, [past, "00000000-0000-4000-8000-000000000999", "checked_in"])), M("an unknown member is refused"));

    // Everyone else is refused, and the founder and the owner still read.
    await as("ava", SET, [past, nim, "no_show"]);
    for (const who of ["fay", "admin", "mia", "nim", "outsider", "guest"]) {
      check(err(await as(who, SET, [past, nim, "checked_in"])), M(`${who} can't mark attendance by hand`));
      check(err(await as(who, RESET, [past, nim])), M(`${who} can't return a mark to the file`));
    }
    check((await eff(nim))?.status === "no_show", M("the refused calls changed nothing"));
    for (const who of ["fay", "admin"]) {
      const r = await as(who, "select member_id from public.attendance_manual where event_id = $1", [past]);
      check(ok(r) && r.rows.some((x) => x.member_id === nim), M(`${who} reads which marks are manual`));
      check(denied(await as(who, "insert into public.attendance_manual (event_id, member_id, status) values ($1, $2, 'checked_in')", [past, nim])), M(`${who} can't write the manual table directly`));
      check(denied(await as(who, "update public.attendance_manual set status = 'checked_in'")), M(`${who} can't update it directly`));
      check(denied(await as(who, "delete from public.attendance_manual")), M(`${who} can't delete from it directly`));
    }
    for (const who of ["nim", "outsider", "guest", "mia"]) check(none(await as(who, "select * from public.attendance_manual")), M(`${who} reads no manual marks`));
    await db.query("delete from public.events where id = $1", [past]);
  }

  // ---- what the holder does NOT get ------------------------------------------------------------------
  for (const t of CLOSED) check(none(await as("ava", `select * from public.${t}`)), L(`reads no ${t}`));
  check(err(await as("ava", "select public.admin_email_owner($1)", [P.nim.email])), L("can't ask who owns an address (admin_email_owner)"));
  check(err(await as("ava", "select * from public.checklist_people()")), L("no checklist"));
  check(err(await as("ava", "select * from public.founder_people()")), L("no founders' board"));
  check(err(await as("ava", "select public.admin_set_job($1, 'attendance', true)", [nim])), L("can't hand out jobs"));
  check(denied(await as("ava", "insert into public.attendance (event_id, member_id, status) values ($1, $2, 'checked_in')", [draft, ava])), L("can't write attendance directly"));
  check(denied(await as("ava", "update public.attendance set status = 'checked_in' where event_id = $1", [draft])), L("can't edit attendance directly"));
  check(denied(await as("ava", "update public.events set title_en = 'x' where id = $1", [draft])), L("can't edit events"));
  check(denied(await as("ava", "insert into public.member_luma_emails (email, member_id) values ('direct@luma.test', $1)", [nim])), L("can't insert a Luma link directly"));
  check(denied(await as("ava", "delete from public.member_luma_emails")), L("can't delete Luma links directly"));
  check(denied(await as("ava", "insert into public.event_files (event_id, path, title_he, title_en) values ($1, 'att-job-draft/x.pdf', 'x', 'x')", [draft])), L("can't add lecture material"));

  // M1 (13.12): links decide who an upload marks present, so founders and the owner only READ them.
  for (const who of ["fay", "admin"]) {
    check(denied(await as(who, "insert into public.member_luma_emails (email, member_id) values ($1, $2)", [`direct-${who}@luma.test`, nim])), L(`${who} can't insert a Luma link directly`));
    check(denied(await as(who, "delete from public.member_luma_emails")), L(`${who} can't delete Luma links directly`));
    check(denied(await as(who, "update public.member_luma_emails set member_id = member_id")), L(`${who} can't update Luma links directly`));
    check(ok(await as(who, "select * from public.member_luma_emails")), L(`${who} still reads the Luma links`));
  }

  // ---- other people ----------------------------------------------------------------------------------
  for (const who of ["mia", "nim", "outsider", "guest"]) {
    check(err(await as(who, IMPORT, [draft, rows, false])), L(`${who} can't run the import`));
    check(err(await as(who, "select public.attendance_link_luma_email($1, $2)", ["y@luma.test", nim])), L(`${who} can't link a Luma address`));
    if (who !== "mia") check(none(await as(who, "select * from public.events where id = $1", [draft])), L(`${who} sees no draft event`));
  }
  // DECISIONS 13.12: founders and the owner only LOOK; the edit right is the job (20261213120000_attendance_editor.sql).
  for (const who of ["admin", "fay"]) {
    const w = who === "admin" ? "the site owner" : "a founder";
    check(err(await as(who, IMPORT, [draft, rows, false])), L(`${w} can't preview an import`));
    check(err(await as(who, IMPORT, [draft, rows, true])), L(`${w} can't save an import`));
    check(err(await as(who, "select public.attendance_link_luma_email($1, $2)", ["y@luma.test", nim])), L(`${w} can't link a Luma address`));
    check(err(await as(who, "select public.attendance_unlink_luma_email('stranger@luma.test')")), L(`${w} can't undo a Luma link`));
    check(ok(await as(who, "select * from public.attendance")) && ok(await as(who, "select * from public.attendance_imports")), L(`${w} still reads attendance and import summaries`));
    const a = (await as(who, "select * from public.my_admin_access()")).rows?.[0] ?? {};
    check(a.attendance === true && a.attendance_edit === false, L(`${w}: my_admin_access says see yes, edit no`));
    check(denied(await as(who, "insert into public.attendance (event_id, member_id, status) values ($1, $2, 'checked_in')", [draft, ava])), L(`${w} can't write attendance directly`));
  }

  // ---- taking the job back -----------------------------------------------------------------------------
  await db.query("delete from public.admin_jobs where member_id = $1 and job::text = 'attendance'", [ava]); // the SQL way
  check(true, L("the job is taken back (SQL)"));
  check(err(await as("ava", IMPORT, [draft, rows, false])), L("then ava can't run the import"));
  check(none(await as("ava", "select * from public.events where id = $1", [draft])), L("nor see the draft event"));
  check(none(await as("ava", "select * from public.attendance where event_id = $1", [draft])), L("nor others' attendance"));
}
