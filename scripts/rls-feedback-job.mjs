// The 'feedback' admin job: supabase/migrations/20261206120000_feedback_job.sql (DECISIONS 06.12).
// Run by scripts/check-db.mjs after rls-feedback-photos.mjs (it needs that file's meetings and answers),
// reusing earlier personas: fay (a founder), admin (the site owner), mia (material job), nim (a listed
// member), outsider, guest; plus fid, a fresh plain member who gets the job from a founder here.
//
// What must hold:
//   * only founders and the owner hand out the job (admin_set_job accepts 'feedback');
//   * the holder gets admin_feedback_results() exactly as a founder does: same rows, same columns,
//     anonymous (no member id, name, email or time of an answer);
//   * the holder gets nothing else: no answers table, no drafts, no members, no emails, no other admin
//     function, no direct writes; my_admin_access says feedback only;
//   * other jobs, plain members, outsiders and guests still can't read the results; taking the job
//     back takes it all away; founders and the owner keep their access.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
  fid: { id: "00000000-0000-4000-8000-0000000008a1", email: "fid.feedback@club.test", name: "Fid Feedback" },
};

export async function runFeedbackJobChecks(db, check) {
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
  const L = (s) => `feedback-job: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const RESULTS = "select * from public.admin_feedback_results()";

  // Fid: a plain listed member.
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [P.fid.id, P.fid.email]);
  const fid = (
    await db.query(
      `with m as (insert into public.members (full_name) values ($1) returning id)
       insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m returning member_id`,
      [P.fid.name, P.fid.email],
    )
  ).rows[0].member_id;
  const nim = (await db.query("select member_id from public.member_emails where email = $1", [P.nim.email])).rows[0].member_id;
  const cohort = (await db.query("select id from public.cohorts limit 1")).rows[0].id;
  const draft = (
    await db.query(
      `insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status)
       values ('fb-job-draft', $1, 'טיוטה', 'Draft', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'draft') returning id`,
      [cohort],
    )
  ).rows[0].id;
  const CLOSED = ["member_emails", "member_luma_emails", "admin_jobs", "founders", "founder_tasks", "member_contacts", "pair_rounds", "speaker_contacts", "attendance"];

  // ---- before the job: a plain member ------------------------------------------------------------------------------
  check(err(await as("fid", RESULTS)), L("before the job: fid can't read the results"));
  check((await as("fid", "select * from public.my_admin_access()")).rows?.[0]?.feedback === false, L("before the job: my_admin_access says no"));

  // ---- handing out the job ------------------------------------------------------------------------------------------
  for (const who of ["fid", "mia", "nim", "outsider", "guest"]) {
    check(err(await as(who, "select public.admin_set_job($1, 'feedback', true)", [fid])), L(`${who} can't hand out the job`));
  }
  check(denied(await as("fid", "insert into public.admin_jobs (member_id, job) values ($1, 'feedback')", [fid])), L("fid can't give themself the job directly"));
  const give = await as("fay", "select public.admin_set_job($1, 'feedback', true)", [fid]);
  check(ok(give), L(`a founder gives fid the job (${give.error ?? "ok"})`));

  // ---- what the holder gets: the same results a founder gets ----------------------------------------------------------------
  const acc = (await as("fid", "select * from public.my_admin_access()")).rows?.[0] ?? {};
  check(acc.feedback === true && !acc.full_access && !acc.material && !acc.pair && !acc.founder && !acc.board && !acc.attendance && !acc.photos && !acc.tools,
    L("my_admin_access: feedback only"));
  const mine = await as("fid", RESULTS);
  const theirs = await as("fay", RESULTS);
  check(ok(mine) && (mine.rows ?? []).length > 0, L(`the holder reads the results (${mine.error ?? "ok"})`));
  check(JSON.stringify(mine.rows) === JSON.stringify(theirs.rows), L("the holder gets exactly what a founder gets (same rows, same order)"));
  const row = mine.rows?.find((r) => r.slug === "fb-past");
  check(row && row.answers === 3 && Number(row.avg_score) === 3.67 && JSON.stringify(row.distribution) === "[0,1,0,1,1]", L("count 3, average 3.67 and the spread"));
  check(row?.improve.includes("more time to talk") && row?.keep.includes("the people"), L("the notes are there"));
  const text = JSON.stringify(mine.rows ?? []);
  const members = (await db.query("select id, full_name from public.members")).rows;
  const emails = (await db.query("select email from public.member_emails")).rows;
  check(members.every((m) => !text.includes(m.id) && !text.includes(m.full_name)) && emails.every((e) => !text.includes(e.email)), L("no member id, name or email in the results"));
  check(Object.keys(mine.rows?.[0] ?? {}).sort().join() === "answers,avg_score,distribution,event_id,improve,keep,slug,starts_at,title_en,title_he", L("no column about people or times of answers"));
  check(!mine.rows?.some((r) => r.slug === "fb-job-draft" || r.slug === "fb-future" || r.slug === "fb-draft"), L("only published meetings that have started"));
  check(ok(await as("admin", RESULTS)) && ok(await as("fay", RESULTS)), L("founders and the owner keep their access"));

  // ---- what the holder does NOT get ----------------------------------------------------------------------------------------------
  check(none(await as("fid", "select * from public.meeting_feedback")), L("reads no one's answers from the table"));
  check(none(await as("fid", "select * from public.events where id = $1", [draft])), L("sees no draft event"));
  check(none(await as("fid", "select * from public.members where id = $1", [nim])), L("reads no other member"));
  for (const t of CLOSED) check(none(await as("fid", `select * from public.${t}`)), L(`reads no ${t}`));
  check(err(await as("fid", "select public.admin_email_owner($1)", [P.nim.email])), L("can't ask who owns an address"));
  check(err(await as("fid", "select * from public.checklist_people()")), L("no checklist"));
  check(err(await as("fid", "select * from public.founder_people()")), L("no founders' board"));
  check(err(await as("fid", "select public.admin_set_job($1, 'feedback', true)", [nim])), L("can't hand out jobs"));
  check(err(await as("fid", "select public.assert_feedback_job()")), L("the assert helper isn't callable by members"));
  check(err(await as("fid", "select public.photos_set_album($1, '')", [draft])), L("no photos job functions"));
  check(err(await as("fid", "select public.admin_import_attendance($1, '[]'::jsonb, false)", [draft])), L("no attendance job functions"));
  check(denied(await as("fid", "insert into public.meeting_feedback (event_id, member_id, score) values ($1, $2, 5)", [draft, fid])), L("can't insert an answer directly"));
  check(denied(await as("fid", "update public.meeting_feedback set score = 1")), L("can't update answers directly"));
  check(denied(await as("fid", "delete from public.meeting_feedback")), L("can't delete answers directly"));
  check(denied(await as("fid", "update public.events set title_en = 'x' where id = $1", [draft])), L("can't edit events"));

  // ---- other people still can't ---------------------------------------------------------------------------------------------------------------
  for (const who of ["mia", "nim", "outsider", "guest"]) check(err(await as(who, RESULTS)), L(`${who} still can't read the results`));
  check(err(await as("nim", "select public.has_feedback_job() as r")) || (await as("nim", "select public.has_feedback_job() as r")).rows?.[0]?.r === false, L("has_feedback_job() is false for a plain member"));

  // ---- taking the job back --------------------------------------------------------------------------------------------------------------------
  check(err(await as("fid", "select public.admin_set_job($1, 'feedback', false)", [fid])), L("the holder can't take it back themself"));
  check(ok(await as("admin", "select public.admin_set_job($1, 'feedback', false)", [fid])), L("the owner takes the job back"));
  check(err(await as("fid", RESULTS)), L("after taking it back: no results"));
  check((await as("fid", "select * from public.my_admin_access()")).rows?.[0]?.feedback === false, L("after taking it back: my_admin_access says no"));
  check(ok(await as("fay", "select public.admin_set_job($1, 'feedback', true)", [fid])) && ok(await as("fid", RESULTS)), L("a founder can give it again"));
  check(ok(await as("fay", "select public.admin_set_job($1, 'feedback', false)", [fid])), L("and take it away"));
}
