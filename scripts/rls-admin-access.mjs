// Who may do what in admin: supabase/migrations/20261130200000_admin_access.sql (DECISIONS 30.11, the
// top rows). Run by scripts/check-db.mjs last, after scripts/rls-founders.mjs, whose personas it reuses:
//   admin  the site owner (full access, not a founder; set in scripts/rls-m2.mjs)
//   fay    a founder (not role admin): full access
//   ed     role admin, no job: nothing
// and adds its own (fake names): mia (role admin + the material job), pip (role admin + the pAIr job).
// member is a plain member (scripts/rls-m2.mjs).
//
// What must hold:
//   * founders and the owner do everything; an editor only their own job; an editor with no job
//     nothing; members nothing; job holders can't hand out jobs; the owner mark has no API at all;
//   * everything outside material and pAIr (events, places, speakers, members and emails,
//     attendance, speaker contacts) is founders + owner only, through RPCs and tables alike;
//   * material: event_content, event_files and the event-files bucket; pAIr: the pair_* tables and
//     admin_pair_* RPCs, plus reading active members and attendance. Both read every event.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  member: { id: "00000000-0000-4000-8000-00000000000b", email: "member@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  ed: { id: "00000000-0000-4000-8000-0000000002f4", email: "ed@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test", name: "Mia Material" },
  pip: { id: "00000000-0000-4000-8000-0000000004a2", email: "pip@club.test", name: "Pip Pair" },
};

export async function runAdminAccessChecks(db, check) {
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
  const L = (s) => `admin-access: ${s}`;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const ok = (r) => !r.error;
  const memberOf = async (email) => (await db.query("select member_id from public.member_emails where email = $1", [email])).rows[0]?.member_id;

  const ids = {};
  for (const who of ["mia", "pip"]) {
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [P[who].id, P[who].email]);
    ids[who] = (
      await db.query(
        `with m as (insert into public.members (full_name, role) values ($1, 'admin') returning id)
         insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m returning member_id`,
        [P[who].name, P[who].email],
      )
    ).rows[0].member_id;
  }
  ids.ed = await memberOf(P.ed.email);
  ids.member = await memberOf(P.member.email);

  // ---- jobs: given by founders and the owner, by member id; nobody else ---------------------------
  for (const who of ["ed", "mia", "pip", "member", "guest"]) {
    check(Boolean((await as(who, "select public.admin_set_job($1, 'material', true)", [ids.ed])).error), L(`${who} can't hand out a job`));
  }
  check(ok(await as("admin", "select public.admin_set_job($1, 'material', true)", [ids.mia])), L("the owner gives mia the material job"));
  check(ok(await as("fay", "select public.admin_set_job($1, 'pair', true)", [ids.pip])), L("a founder gives pip the pAIr job"));
  check(ok(await as("fay", "select public.admin_set_job($1, 'pair', true)", [ids.pip])), L("giving it twice is a no-op"));
  check(Boolean((await as("fay", "select public.admin_set_job($1, 'pair', true)", ["00000000-0000-4000-8000-000000000999"])).error), L("a job needs an active member"));
  check(denied(await as("admin", "insert into public.admin_jobs (member_id, job) values ($1, 'pair')", [ids.ed])), L("no direct writes to jobs, even for the owner"));
  check(denied(await as("mia", "insert into public.admin_jobs (member_id, job) values ($1, 'pair')", [ids.mia])), L("a job holder can't give themself another job"));
  check((await as("admin", "select member_id from public.admin_jobs")).rows?.length === 2, L("full admins read who holds a job"));
  check(none(await as("mia", "select member_id from public.admin_jobs")), L("job holders don't read the jobs list"));
  for (const who of ["admin", "fay", "ed", "member"]) {
    check(Boolean((await as(who, "select * from public.site_owners")).error), L(`${who} can't read the owner mark (no grants)`));
    check(Boolean((await as(who, "insert into public.site_owners (member_id) values ($1)", [ids.ed])).error), L(`${who} can't set an owner mark`));
  }

  // ---- what each one gets ------------------------------------------------------------------------
  const access = async (who) => (await as(who, "select * from public.my_admin_access()")).rows?.[0] ?? {};
  const shape = (a) => [a.full_access, a.material, a.pair, a.founder, a.board].map((x) => (x ? 1 : 0)).join("");
  const expected = { admin: "11101", fay: "11111", ed: "00000", mia: "01000", pip: "00100", member: "00000" };
  for (const [who, want] of Object.entries(expected)) {
    const got = shape(await access(who));
    check(got === want, L(`${who}: access full/material/pair/founder/board = ${got} (want ${want})`));
  }
  check(Boolean((await as("guest", "select * from public.my_admin_access()")).error), L("guests can't ask"));

  // ---- founders + owner only: everything outside material and pAIr --------------------------------
  const cohort = (await db.query("select id from public.cohorts where slug = '02'")).rows[0].id;
  const opener = (await db.query("select id from public.events where slug = 'cohort-02-opening'")).rows[0].id;
  const payload = (slug) => ({
    slug,
    cohort_id: cohort,
    kind: "lecture",
    title_he: "הרצאה",
    title_en: "Lecture",
    starts_at: "2027-05-05T16:00:00Z",
    ends_at: "2027-05-05T18:00:00Z",
    venue_id: "",
    is_tentative: false,
    status: "draft",
    speaker_ids: [],
  });
  const save = (who, p) => as(who, "select public.admin_save_event($1::jsonb) as id", [JSON.stringify(p)]);
  for (const who of ["ed", "mia", "pip", "member"]) {
    check(Boolean((await save(who, payload(`acc-${who}`))).error), L(`${who} can't create an event (admin_save_event)`));
    check(denied(await as(who, "insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at) values ($1, $2, 'x', 'x', now(), now() + interval '1 hour')", [`acc-direct-${who}`, cohort])), L(`${who} can't insert an event directly`));
    check(denied(await as(who, "update public.events set title_en = 'x' where id = $1", [opener])), L(`${who} can't edit an event`));
    check(denied(await as(who, "delete from public.events where id = $1", [opener])), L(`${who} can't delete an event`));
    check(denied(await as(who, "update public.venues set name_en = 'x'")), L(`${who} can't edit places`));
    check(denied(await as(who, "insert into public.speakers (slug, name_he, name_en) values ($1, 'x', 'x')", [`acc-${who}`])), L(`${who} can't add a speaker`));
    check(Boolean((await as(who, "select * from public.admin_speaker_contact_status()")).error), L(`${who} can't read speakers' contact status`));
    check(Boolean((await as(who, "select public.admin_add_member('acc@evil.test', 'Evil', 'member')")).error), L(`${who} can't add a member`));
    check(none(await as(who, "select email from public.member_emails where email <> $1", [P[who].email])), L(`${who} can't read the club's emails`));
    check(none(await as(who, "select id from public.attendance_imports")), L(`${who} can't read attendance imports`));
    check(Boolean((await as(who, "select * from public.admin_import_attendance($1, '[]'::jsonb, false)", [opener])).error), L(`${who} can't import attendance`));
  }
  const created = await save("admin", payload("acc-owner-draft"));
  const draft = created.rows?.[0]?.id;
  check(Boolean(draft), L(`the owner creates an event (${created.error ?? "ok"})`));
  check(ok(await save("fay", { ...payload("acc-owner-draft"), id: draft, title_en: "By a founder" })), L("a founder (not role admin) edits it"));
  check(((await as("fay", "select email from public.member_emails")).rows?.length ?? 0) > 0, L("a founder reads the club's emails"));
  check(ok(await as("admin", "select * from public.admin_speaker_contact_status()")), L("the owner reads speakers' contact status"));

  // ---- both jobs read every event, drafts included; others don't ---------------------------------
  for (const who of ["mia", "pip"]) {
    check((await as(who, "select id from public.events where id = $1", [draft])).rows?.length === 1, L(`${who} reads draft events (to pick one)`));
  }
  check(none(await as("ed", "select id from public.events where id = $1", [draft])), L("ed doesn't see drafts"));
  check(none(await as("member", "select id from public.events where id = $1", [draft])), L("a member doesn't see drafts"));

  // ---- material ----------------------------------------------------------------------------------
  const content = await as("mia", "insert into public.event_content (event_id, section, body_he) values ($1, 'resources', 'קישורים') returning id", [draft]);
  check(ok(content) && content.rows?.length === 1, L(`mia adds lecture content (${content.error ?? "ok"})`));
  check(!denied(await as("mia", "update public.event_content set body_en = 'Links' where event_id = $1", [draft])), L("mia edits it"));
  const up = await as("mia", "insert into storage.objects (bucket_id, name) values ('event-files', 'cohort-02-opening/acc-mia.pdf') returning name");
  check(ok(up), L(`mia uploads a file to event-files (${up.error ?? "ok"})`));
  const file = await as("mia", "insert into public.event_files (event_id, path, title_he, title_en, status) values ($1, 'cohort-02-opening/acc-mia.pdf', 'קובץ', 'File', 'draft') returning id", [opener]);
  check(ok(file), L(`mia adds a file row (${file.error ?? "ok"})`));
  check(!denied(await as("mia", "delete from public.event_files where path = 'cohort-02-opening/acc-mia.pdf'")), L("mia deletes it"));
  check(!denied(await as("mia", "delete from storage.objects where bucket_id = 'event-files' and name = 'cohort-02-opening/acc-mia.pdf'")), L("mia deletes the stored file"));
  for (const who of ["ed", "pip", "member"]) {
    check(denied(await as(who, "insert into public.event_content (event_id, section, body_he) values ($1, 'takeaways', 'x')", [draft])), L(`${who} can't add lecture content`));
    check(denied(await as(who, "update public.event_content set body_en = 'x' where event_id = $1", [draft])), L(`${who} can't edit lecture content`));
    check(denied(await as(who, "insert into storage.objects (bucket_id, name) values ('event-files', $1)", [`cohort-02-opening/acc-${who}.pdf`])), L(`${who} can't upload to event-files`));
    check(denied(await as(who, "insert into public.event_files (event_id, path, title_he, title_en) values ($1, $2, 'x', 'x')", [opener, `cohort-02-opening/acc-${who}.pdf`])), L(`${who} can't add a file row`));
    check(none(await as(who, "select id from public.event_content where event_id = $1", [draft])), L(`${who} can't read a draft event's content`));
  }
  check(ok(await as("admin", "insert into public.event_content (event_id, section, body_he) values ($1, 'takeaways', 'x')", [draft])), L("the owner adds lecture content too"));

  // ---- pAIr --------------------------------------------------------------------------------------
  const pubEvent = (await db.query("select id from public.events where status = 'published' order by starts_at limit 1")).rows[0].id;
  for (const who of ["ed", "mia", "member"]) {
    check(Boolean((await as(who, "select public.admin_pair_open_round($1)", [pubEvent])).error), L(`${who} can't open a pAIr round`));
    check(none(await as(who, "select id from public.pair_rounds")), L(`${who} reads no pAIr rounds`));
    check(none(await as(who, "select member_id from public.attendance where member_id <> $1", [ids[who]])), L(`${who} reads nobody else's attendance`));
    check(((await as(who, "select id from public.members")).rows?.length ?? 0) <= 1, L(`${who} reads no members list`));
  }
  const round = await as("pip", "select public.admin_pair_open_round($1) as id", [pubEvent]);
  const rid = round.rows?.[0]?.id;
  check(Boolean(rid), L(`pip opens a pAIr round (${round.error ?? "ok"})`));
  check((await as("pip", "select id from public.pair_rounds where id = $1", [rid])).rows?.length === 1, L("pip reads the round"));
  const people = (await as("pip", "select id from public.members")).rows ?? [];
  check(people.length > 2, L(`pip reads the active members (${people.length})`));
  check(ok(await as("pip", "select member_id from public.attendance")), L("pip reads attendance (who registered)"));
  check(none(await as("pip", "select email from public.member_emails where email <> $1", [P.pip.email])), L("pip still reads no emails"));
  const two = people.slice(0, 2).map((r) => r.id);
  check(ok(await as("pip", "select public.admin_pair_set_people($1, $2::uuid[])", [rid, two])), L("pip sets who's coming"));
  check(ok(await as("pip", "select public.admin_pair_save_groups($1, $2::jsonb)", [rid, JSON.stringify([two])])), L("pip saves the conversations"));
  check(Boolean((await as("mia", "select public.admin_pair_publish($1, true)", [rid])).error), L("mia can't publish it"));
  check(ok(await as("pip", "select public.admin_pair_publish($1, true)", [rid])), L("pip publishes it"));
  const gid = (await as("pip", "select id from public.pair_groups where round_id = $1", [rid])).rows?.[0]?.id;
  check(ok(await as("pip", "select public.admin_pair_mark_group($1, 'met')", [gid])), L("pip marks a conversation"));
  check(Boolean((await as("ed", "select public.admin_pair_delete_round($1)", [rid])).error), L("ed can't delete it"));
  check(ok(await as("pip", "select public.admin_pair_delete_round($1)", [rid])), L("pip deletes the round"));
  check(denied(await as("pip", "update public.members set full_name = 'x' where id = $1", [ids.ed])), L("pip can't edit members"));
  check(denied(await as("pip", "update public.attendance set status = 'checked_in'")), L("pip can't change attendance"));

  // ---- the admin mark: a plain update; it grants nothing by itself -------------------------------
  await db.query("update public.members set role = 'member' where id = $1", [ids.ed]);
  check((await db.query("select role::text from public.members where id = $1", [ids.ed])).rows[0].role === "member", L("removing the admin mark is one update by member id"));
  check(shape(await access("ed")) === "00000", L("ed still has nothing"));
  await db.query("update public.members set role = 'member' where id = $1", [ids.pip]);
  check(shape(await access("pip")) === "00100", L("a job doesn't depend on the admin mark"));
  check(ok(await as("fay", "select public.admin_set_job($1, 'pair', false)", [ids.pip])), L("a founder takes the job back"));
  check(shape(await access("pip")) === "00000", L("and pip has nothing"));
}
