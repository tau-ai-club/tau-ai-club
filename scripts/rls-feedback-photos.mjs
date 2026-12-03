// Meeting feedback and meeting photos: supabase/migrations/20261204120000_feedback_and_photos.sql
// (DECISIONS 03.12). Run by scripts/check-db.mjs last, reusing earlier personas: fay (a founder),
// admin (the site owner), mia (material job), nim (a listed member), outsider and guest; plus kit (a
// fresh member who also answers) and pho (a fresh member who gets the 'photos' job from a founder).
// All names are made up.
//
// What must hold:
//   * feedback: a member answers (score 1-5; two optional notes) only for a published meeting that has
//     started, one answer each, and can change it; nobody writes the table directly; each member reads
//     only their own row, founders and the owner included; founders and the owner get the results
//     through admin_feedback_results(), with counts, average, spread and notes but NO member id, name,
//     email or time; everyone else is refused;
//   * photos: only founders, the owner and a 'photos' job holder register (max 10 per meeting), remove
//     and order photos and set the Drive link (Drive links only); they read every meeting; they get
//     nothing else (no emails, no feedback, no results, no direct writes); members read the photos and
//     album of published meetings only, and Storage lets them read only registered files of those;
//     guests, outsiders and other jobs get nothing; taking the job back takes it all away.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
  kit: { id: "00000000-0000-4000-8000-0000000006a1", email: "kit.fb@club.test", name: "Kit Feedback" },
  pho: { id: "00000000-0000-4000-8000-0000000006a2", email: "pho.photos@club.test", name: "Pho Photos" },
};

export async function runFeedbackPhotosChecks(db, check) {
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
  const L = (s) => `feedback-photos: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const memberOf = async (email) => (await db.query("select member_id from public.member_emails where email = $1", [email])).rows[0]?.member_id;
  const addMember = async (p) => {
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [p.id, p.email]);
    return (
      await db.query(
        `with m as (insert into public.members (full_name) values ($1) returning id)
         insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m returning member_id`,
        [p.name, p.email],
      )
    ).rows[0].member_id;
  };

  const kit = await addMember(P.kit);
  const pho = await addMember(P.pho);
  const nim = await memberOf(P.nim.email);
  const fay = await memberOf(P.fay.email);
  const cohort = (await db.query("select id from public.cohorts limit 1")).rows[0].id;
  const mkEvent = async (slug, startsSql, status) =>
    (
      await db.query(
        `insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status)
         values ($1, $2, 'מפגש', 'Meeting ' || $1, ${startsSql}, ${startsSql} + interval '2 hours', $3) returning id`,
        [slug, cohort, status],
      )
    ).rows[0].id;
  const past = await mkEvent("fb-past", "now() - interval '3 hours'", "published");
  const future = await mkEvent("fb-future", "now() + interval '3 days'", "published");
  const draftPast = await mkEvent("fb-draft", "now() - interval '5 hours'", "draft");

  // ---- feedback: who may answer, and when ------------------------------------------------------------------
  const SAVE = "select public.save_my_feedback($1, $2, $3, $4)";
  check(ok(await as("nim", SAVE, [past, 4, "more time to talk", "the demos"])), L("a member answers for a meeting that has started"));
  check(err(await as("nim", SAVE, [future, 4, null, null])), L("not before the meeting starts"));
  check(err(await as("nim", SAVE, [draftPast, 4, null, null])), L("not for a draft meeting"));
  check(err(await as("nim", SAVE, ["00000000-0000-4000-8000-000000000999", 4, null, null])), L("not for an unknown meeting"));
  for (const bad of [0, 6, null]) check(err(await as("nim", SAVE, [past, bad, null, null])), L(`a score of ${bad} is refused`));
  check(err(await as("nim", SAVE, [past, 3, "x".repeat(2001), null])), L("a too-long note is refused"));
  check(ok(await as("nim", SAVE, [past, 3, "x".repeat(2000), null])), L("a 2000-character note is fine"));
  for (const who of ["outsider", "guest"]) check(err(await as(who, SAVE, [past, 5, null, null])), L(`${who} can't answer`));

  // One answer each, and it can be changed.
  check(ok(await as("nim", SAVE, [past, 5, "  more time to talk  ", "   "])), L("a member changes their answer"));
  const mine = await as("nim", "select * from public.meeting_feedback");
  check(ok(mine) && mine.rows.length === 1 && mine.rows[0].score === 5 && mine.rows[0].improve_note === "more time to talk" && mine.rows[0].keep_note === null,
    L("still one answer: the new score, notes trimmed, an empty note is none"));
  check(ok(await as("kit", SAVE, [past, 2, "start on time", "the room"])), L("a second member answers"));
  check(ok(await as("fay", SAVE, [past, 4, null, "the people"])), L("a founder answers as a member too"));
  check((await db.query("select count(*)::int as n from public.meeting_feedback where event_id = $1", [past])).rows[0].n === 3, L("three answers, one per member"));

  // ---- feedback: reading and writing the table ---------------------------------------------------------------
  check((await as("kit", "select member_id from public.meeting_feedback")).rows.every((r) => r.member_id === kit), L("a member reads only their own answer"));
  for (const who of ["fay", "admin"]) {
    const r = await as(who, "select member_id from public.meeting_feedback");
    check(ok(r) && r.rows.every((x) => x.member_id === fay), L(`${who} reads no one else's answer from the table`));
  }
  check(none(await as("admin", "select * from public.meeting_feedback")), L("the site owner (no answer of their own) reads nothing from the table"));
  for (const who of ["outsider", "guest", "mia"]) check(none(await as(who, "select * from public.meeting_feedback")), L(`${who} reads nothing`));
  for (const who of ["nim", "fay", "admin"]) {
    check(denied(await as(who, "insert into public.meeting_feedback (event_id, member_id, score) values ($1, $2, 5)", [past, pho])), L(`${who} can't insert an answer directly`));
    check(denied(await as(who, "update public.meeting_feedback set score = 1")), L(`${who} can't update answers directly`));
    check(denied(await as(who, "delete from public.meeting_feedback")), L(`${who} can't delete answers directly`));
  }

  // ---- feedback: the results (anonymous) --------------------------------------------------------------------
  for (const who of ["nim", "kit", "mia", "outsider", "guest"]) check(err(await as(who, "select * from public.admin_feedback_results()")), L(`${who} can't read the results`));
  for (const who of ["fay", "admin"]) {
    const res = await as(who, "select * from public.admin_feedback_results()");
    const row = res.rows?.find((r) => r.slug === "fb-past");
    check(ok(res) && row && row.answers === 3 && Number(row.avg_score) === 3.67, L(`${who} gets the average (3.67) and the count (3)`));
    check(JSON.stringify(row?.distribution) === "[0,1,0,1,1]", L(`${who} gets the spread of scores`));
    check(row?.improve.length === 2 && row?.keep.length === 2 && row.improve.includes("more time to talk") && row.keep.includes("the people"), L(`${who} gets all the notes`));
    check(!res.rows?.some((r) => r.slug === "fb-future" || r.slug === "fb-draft"), L(`${who}: only published meetings that have started`));
    const text = JSON.stringify(res.rows ?? []);
    const secrets = [nim, kit, fay, P.nim.email, P.kit.email, P.fay.email, P.kit.name, "Kit"];
    check(secrets.every((s) => !text.includes(s)), L(`${who}'s results hold no member id, name or email`));
    check(Object.keys(res.rows?.[0] ?? {}).sort().join() === "answers,avg_score,distribution,event_id,improve,keep,slug,starts_at,title_en,title_he",
      L(`${who}'s result columns carry nothing about people or times of answers`));
  }
  check((await as("fay", "select * from public.admin_feedback_results()")).rows?.find((r) => r.slug === "fb-future") === undefined, L("a meeting that hasn't started has no results row"));

  // ---- photos: before the job -------------------------------------------------------------------------------------
  const objs = [];
  for (let i = 0; i < 12; i++) {
    const path = (await db.query("select 'fb-past/' || gen_random_uuid() || '.jpg' as p")).rows[0].p;
    await db.query("insert into storage.objects (bucket_id, name) values ('meeting-photos', $1)", [path]);
    objs.push(path);
  }
  const strayPath = (await db.query("select 'fb-future/' || gen_random_uuid() || '.webp' as p")).rows[0].p;
  await db.query("insert into storage.objects (bucket_id, name) values ('meeting-photos', $1)", [strayPath]);
  const REG = "select public.photos_register($1, $2) as id";
  check(err(await as("pho", REG, [past, objs[0]])), L("before the job: pho can't register a photo"));
  check(none(await as("pho", "select * from public.events where id = $1", [draftPast])), L("before the job: pho sees no draft meeting"));
  check((await as("pho", "select * from public.my_admin_access()")).rows?.[0]?.photos === false, L("before the job: my_admin_access says no"));
  for (const who of ["pho", "mia", "nim", "outsider", "guest"]) {
    check(err(await as(who, "select public.admin_set_job($1, 'photos', true)", [pho])), L(`${who} can't hand out the job`));
  }
  check(denied(await as("pho", "insert into public.admin_jobs (member_id, job) values ($1, 'photos')", [pho])), L("pho can't give themselves the job directly"));
  const give = await as("fay", "select public.admin_set_job($1, 'photos', true)", [pho]);
  check(ok(give), L(`a founder gives pho the job (${give.error ?? "ok"})`));

  // ---- photos: what the holder gets ------------------------------------------------------------------------------
  const acc = (await as("pho", "select * from public.my_admin_access()")).rows?.[0] ?? {};
  check(acc.photos === true && !acc.full_access && !acc.material && !acc.pair && !acc.attendance && !acc.founder && !acc.board, L("my_admin_access: photos only"));
  const mem = (await as("fay", "select * from public.my_admin_access()")).rows?.[0] ?? {};
  check(mem.photos === true && mem.full_access === true, L("a founder holds the photos job too"));
  check(!none(await as("pho", "select id from public.events where id = $1", [draftPast])), L("reads every meeting, drafts too"));
  const first = await as("pho", REG, [past, objs[0]]);
  check(ok(first) && first.rows[0].id, L(`registers a photo (${first.error ?? "ok"})`));
  check(err(await as("pho", REG, [past, objs[0]])), L("the same file can't be registered twice"));
  check(err(await as("pho", REG, [future, objs[1]])), L("a file named for another meeting is refused"));
  check(err(await as("pho", REG, [past, "fb-past/" + "00000000-0000-4000-8000-000000000001.jpg"])), L("a file that isn't in the bucket is refused"));
  check(err(await as("pho", REG, [past, "fb-past/not-a-uuid.jpg"])), L("a name that isn't one the app issues is refused"));
  check(err(await as("pho", REG, [past, "fb-past/../x.jpg"])), L("a path with .. is refused"));
  check(err(await as("pho", REG, ["00000000-0000-4000-8000-000000000999", objs[1]])), L("an unknown meeting is refused"));
  for (let i = 1; i < 10; i++) check(ok(await as("pho", REG, [past, objs[i]])), L(`registers photo ${i + 1} of 10`));
  const eleven = await as("pho", REG, [past, objs[10]]);
  check(err(eleven) && /too_many_photos/.test(eleven.error), L("an 11th photo is refused"));
  const listed = await as("pho", "select id, sort from public.meeting_photos where event_id = $1 order by sort", [past]);
  check(listed.rows?.length === 10 && listed.rows.every((r, i) => r.sort === i + 1), L("ten photos, in order 1 to 10"));

  // Order.
  const idsNow = listed.rows.map((r) => r.id);
  const reversed = [...idsNow].reverse();
  check(ok(await as("pho", "select public.photos_set_order($1, $2::uuid[])", [past, reversed])), L("puts the photos in a new order"));
  const after = await as("pho", "select id from public.meeting_photos where event_id = $1 order by sort", [past]);
  check(JSON.stringify(after.rows.map((r) => r.id)) === JSON.stringify(reversed), L("the new order sticks"));
  check(err(await as("pho", "select public.photos_set_order($1, $2::uuid[])", [past, idsNow.slice(1)])), L("a list missing a photo is refused"));
  check(err(await as("pho", "select public.photos_set_order($1, $2::uuid[])", [past, [...idsNow.slice(1), idsNow[1]]])), L("a list with a repeat is refused"));
  check(err(await as("pho", "select public.photos_set_order($1, $2::uuid[])", [past, [...idsNow.slice(1), "00000000-0000-4000-8000-000000000999"]])), L("a list with a stranger is refused"));

  // The Drive link.
  const ALB = "select public.photos_set_album($1, $2)";
  check(ok(await as("pho", ALB, [past, "https://drive.google.com/drive/folders/1AbC_dEf-GhI?usp=sharing"])), L("sets the Drive folder link"));
  for (const bad of ["http://drive.google.com/drive/folders/x", "https://drive.google.com.evil.test/x", "https://evil.test/drive.google.com/x", "javascript:alert(1)",
    "https://drive.google.com/x y", "https://drive.google.com/", "https://drive.google.com/" + "a".repeat(300), "https://docs.google.com/document/d/x"])
    check(err(await as("pho", ALB, [past, bad])), L(`refuses ${bad.slice(0, 40)}`));
  check(ok(await as("pho", ALB, [past, "https://drive.google.com/drive/folders/NEW?usp=sharing"])) && (await db.query("select drive_url from public.meeting_albums where event_id = $1", [past])).rows[0].drive_url.endsWith("NEW?usp=sharing"),
    L("changes the link (one per meeting)"));
  check(err(await as("pho", ALB, ["00000000-0000-4000-8000-000000000999", "https://drive.google.com/drive/folders/x"])), L("an unknown meeting is refused"));

  // ---- members read ------------------------------------------------------------------------------------------------
  const seen = await as("nim", "select * from public.meeting_photos");
  check(ok(seen) && seen.rows.length === 10, L("a member reads the ten photos of the published meeting"));
  check((await as("nim", "select drive_url from public.meeting_albums")).rows?.length === 1, L("and the album link"));
  const stObjs = await as("nim", "select name from storage.objects where bucket_id = 'meeting-photos'");
  check(stObjs.rows?.length === 10 && stObjs.rows.every((r) => objs.slice(0, 10).includes(r.name)), L("Storage shows a member only the registered files (not the 2 unregistered, not the stray)"));
  // A draft meeting's photos stay hidden from members but not from the job.
  const dpath = (await db.query("select 'fb-draft/' || gen_random_uuid() || '.png' as p")).rows[0].p;
  await db.query("insert into storage.objects (bucket_id, name) values ('meeting-photos', $1)", [dpath]);
  check(ok(await as("pho", REG, [draftPast, dpath])), L("the job registers a photo on a draft meeting"));
  check(ok(await as("pho", ALB, [draftPast, "https://drive.google.com/drive/folders/DRAFT"])), L("and a link"));
  check(!(await as("nim", "select path from public.meeting_photos")).rows.some((r) => r.path === dpath), L("a member doesn't see a draft meeting's photo"));
  check((await as("nim", "select * from public.meeting_albums")).rows.length === 1, L("nor its album"));
  check(none(await as("nim", "select name from storage.objects where name = $1", [dpath])), L("nor its file in Storage"));
  check(!none(await as("pho", "select name from storage.objects where name = $1", [dpath])), L("the job sees it"));
  for (const who of ["outsider", "guest"]) {
    check(none(await as(who, "select * from public.meeting_photos")), L(`${who} reads no photos`));
    check(none(await as(who, "select * from public.meeting_albums")), L(`${who} reads no album`));
    check(none(await as(who, "select name from storage.objects where bucket_id = 'meeting-photos'")), L(`${who} sees no files in Storage`));
  }

  // ---- Storage writes --------------------------------------------------------------------------------------------------
  const up = (who, name) => as(who, "insert into storage.objects (bucket_id, name) values ('meeting-photos', $1)", [name]);
  const upName = (await db.query("select 'fb-past/' || gen_random_uuid() || '.jpg' as p")).rows[0].p;
  check(ok(await up("pho", upName)), L("the job uploads into the bucket"));
  check(denied(await up("nim", upName.replace(".jpg", "x.jpg"))), L("a member can't upload"));
  check(denied(await up("mia", upName.replace(".jpg", "y.jpg"))), L("the material job can't upload"));
  check(denied(await as("pho", "insert into storage.objects (bucket_id, name) values ('event-files', 'x/y.pdf')")), L("the photos job can't write the event-files bucket"));
  check(denied(await as("nim", "delete from storage.objects where bucket_id = 'meeting-photos'")), L("a member can't delete files"));
  check(ok(await as("pho", "delete from storage.objects where name = $1", [upName])) && none(await as("pho", "select * from storage.objects where name = $1", [upName])), L("the job deletes a file"));
  const bucket = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'meeting-photos'")).rows[0];
  check(bucket && bucket.public === false && Number(bucket.file_size_limit) === 8388608 && bucket.allowed_mime_types.sort().join() === "image/jpeg,image/png,image/webp", L("the bucket is private, 8 MB, jpeg/png/webp only"));

  // ---- remove ------------------------------------------------------------------------------------------------------------
  const rm = await as("pho", "select public.photos_remove($1) as p", [idsNow[0]]);
  check(ok(rm) && rm.rows[0].p === objs[0], L("removing a photo returns its file name for Storage"));
  check((await as("pho", "select * from public.meeting_photos where event_id = $1", [past])).rows.length === 9, L("and the list has 9"));
  check(ok(await as("pho", REG, [past, objs[10]])), L("then there's room for another"));
  check((await as("pho", "select public.photos_remove($1) as p", [idsNow[0]])).rows?.[0]?.p === null, L("removing it again is empty, not an error"));

  // After removals, in any order, the meeting can always get back to 10 (the sort check allows 1..10).
  const sorts = async () => (await as("pho", "select sort from public.meeting_photos where event_id = $1 order by sort", [past])).rows.map((r) => r.sort);
  const newObj = async () => {
    const path = (await db.query("select 'fb-past/' || gen_random_uuid() || '.jpg' as p")).rows[0].p;
    await db.query("insert into storage.objects (bucket_id, name) values ('meeting-photos', $1)", [path]);
    return path;
  };
  const bySort = async (n) => (await as("pho", "select id from public.meeting_photos where event_id = $1 and sort = $2", [past, n])).rows[0].id;
  const ONE_TO = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => i + 1));
  check(JSON.stringify(await sorts()) === ONE_TO(10), L("full again: places 1 to 10"));
  check(ok(await as("pho", "select public.photos_remove($1)", [await bySort(3)])) && JSON.stringify(await sorts()) === ONE_TO(9), L("removing one from the middle closes the gap"));
  check(ok(await as("pho", REG, [past, await newObj()])) && JSON.stringify(await sorts()) === ONE_TO(10), L("then the next upload fits (back to 10)"));
  for (const n of [10, 1, 5]) check(ok(await as("pho", "select public.photos_remove($1)", [await bySort(n)])), L(`removes the photo at place ${n}`));
  for (let i = 0; i < 3; i++) check(ok(await as("pho", REG, [past, await newObj()])), L(`re-adds photo ${i + 1} of 3`));
  check(JSON.stringify(await sorts()) === ONE_TO(10), L("after removals in any order, back to exactly 1 to 10"));
  // Even if a gap is there (made as superuser), the next upload takes the lowest free place, never 11.
  await db.query("delete from public.meeting_photos where sort = 4 and event_id = $1", [past]);
  check(ok(await as("pho", REG, [past, await newObj()])), L("a gap left in the numbers doesn't block the next upload"));
  check(JSON.stringify(await sorts()) === ONE_TO(10), L("it takes the gap: places 1 to 10, never 11"));

  // ---- what the holder does NOT get -----------------------------------------------------------------------------------------
  const CLOSED = ["member_emails", "member_luma_emails", "admin_jobs", "founders", "founder_tasks", "member_contacts", "pair_rounds", "speaker_contacts"];
  for (const t of CLOSED) check(none(await as("pho", `select * from public.${t}`)), L(`reads no ${t}`));
  check(err(await as("pho", "select * from public.admin_feedback_results()")), L("can't read the feedback results"));
  check(none(await as("pho", "select * from public.meeting_feedback")), L("reads no one's feedback"));
  check(err(await as("pho", "select public.admin_set_job($1, 'photos', true)", [nim])), L("can't hand out jobs"));
  check(denied(await as("pho", "insert into public.meeting_photos (event_id, path, sort) values ($1, $2, 1)", [past, objs[11]])), L("can't insert photos directly"));
  check(denied(await as("pho", "update public.meeting_photos set sort = 10")), L("can't update photos directly"));
  check(denied(await as("pho", "delete from public.meeting_photos")), L("can't delete photos directly"));
  check(denied(await as("pho", "insert into public.meeting_albums (event_id, drive_url) values ($1, 'https://drive.google.com/x')", [future])), L("can't insert an album directly"));
  check(denied(await as("pho", "update public.meeting_albums set drive_url = 'https://drive.google.com/y'")), L("can't update albums directly"));
  check(denied(await as("pho", "delete from public.meeting_albums")), L("can't delete albums directly"));
  check(denied(await as("pho", "update public.events set title_en = 'x' where id = $1", [past])), L("can't edit meetings"));
  check(denied(await as("pho", "insert into public.event_files (event_id, path, title_he, title_en) values ($1, 'fb-past/x.pdf', 'x', 'x')", [past])), L("can't add lecture material"));

  // ---- other people -----------------------------------------------------------------------------------------------------------
  for (const who of ["mia", "nim", "outsider", "guest"]) {
    check(err(await as(who, REG, [past, objs[11]])), L(`${who} can't register a photo`));
    check(err(await as(who, "select public.photos_remove($1)", [idsNow[1]])), L(`${who} can't remove a photo`));
    check(err(await as(who, "select public.photos_set_order($1, $2::uuid[])", [past, reversed])), L(`${who} can't reorder`));
    check(err(await as(who, ALB, [past, "https://drive.google.com/drive/folders/z"])), L(`${who} can't set the link`));
    check(none(await as(who, "select * from public.events where id = $1", [draftPast])) || who === "mia", L(`${who} sees no draft meeting`));
  }
  const ownerReg = await as("admin", REG, [past, objs[11]]);
  check(err(ownerReg) && /too_many_photos/.test(ownerReg.error), L("the site owner is held to the same limit of 10"));
  check(ok(await as("fay", ALB, [past, "https://drive.google.com/drive/folders/FOUNDER"])), L("a founder sets the link"));

  // ---- taking the job back -------------------------------------------------------------------------------------------------------
  check(ok(await as("admin", "select public.admin_set_job($1, 'photos', false)", [pho])), L("the owner takes the job back"));
  check(err(await as("pho", ALB, [past, "https://drive.google.com/drive/folders/q"])), L("then pho can't set the link"));
  check(none(await as("pho", "select * from public.events where id = $1", [draftPast])), L("nor see the draft meeting"));
  check(none(await as("pho", "select name from storage.objects where name = $1", [dpath])), L("nor its files"));
  check(denied(await up("pho", upName)), L("nor upload"));
}
