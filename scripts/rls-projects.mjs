// Projects in the shared area: supabase/migrations/20261206140000_projects.sql (DECISIONS 06.12). Run by
// scripts/check-db.mjs after the toolbox checks, reusing earlier personas: fay (a founder), admin (the site owner),
// nim (a listed member), outsider and guest; plus pat (a fresh member who posts), cleo (a co-builder), dan (a fresh
// member) and jo (a fresh member who gets the 'tools' job). All names are made up.
//
// What must hold:
//   * guests and signed-in non-members read NOTHING (no table, no function result, no cover file);
//   * a member posts (live at once; max 6 a day; fields checked; http(s) and github.com links only), adds co-builders
//     (active members only, max 5 others), and every builder edits and may hide it; others can't;
//   * one "שימושי" like per member, one report per member; nobody writes a table directly;
//   * what members read carries no email or phone, only builders' id / name / photo path;
//   * covers: private bucket, 3 MB, jpeg / png / webp, only the issued names; members read, guests don't;
//   * the 'tools' job (and founders, the owner) reads hidden projects and reports, edits or hides any; nothing else.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  pat: { id: "00000000-0000-4000-8000-0000000009a1", email: "pat.projects@club.test", name: "Pat Projects" },
  cleo: { id: "00000000-0000-4000-8000-0000000009a2", email: "cleo.projects@club.test", name: "Cleo Co" },
  dan: { id: "00000000-0000-4000-8000-0000000009a3", email: "dan.projects@club.test", name: "Dan Other" },
  jo: { id: "00000000-0000-4000-8000-0000000009a4", email: "jo.projects@club.test", name: "Jo Toolsjob" },
};

export async function runProjectsChecks(db, check) {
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
  const L = (s) => `projects: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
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
  const pat = await addMember(P.pat);
  const cleo = await addMember(P.cleo);
  const dan = await addMember(P.dan);
  const jo = await addMember(P.jo);
  check(ok(await as("admin", "select public.admin_set_job($1, 'tools', true)", [jo])), L("the owner gives jo the tools job"));

  const ADD = "select public.project_add($1, $2, $3, $4::text[], $5, $6, $7, $8::uuid[]) as slug";
  const add = (who, o = {}) => {
    const g = (k, d) => (k in o ? o[k] : d);
    return as(who, ADD, [g("title", "StudyPlan"), g("tagline", "Builds a study plan from your exam dates."), g("desc", "A longer story about how it was built."),
      g("tools", ["Claude Code", "Supabase"]), g("live", "https://studyplan.example.com"), g("gh", "https://github.com/pat/studyplan"), g("cover", null), g("builders", [])]);
  };
  const slugOf = (r) => r.rows[0].slug;

  // ---- posting ------------------------------------------------------------------------------------------------------------
  const first = await add("pat", { builders: [cleo] });
  check(ok(first) && /^project-[a-z0-9]{10}$/.test(slugOf(first)), L("a member posts and gets the slug"));
  const slug1 = slugOf(first);
  const row1 = (await db.query("select * from public.projects where slug = $1", [slug1])).rows[0];
  check(row1.status === "published" && row1.vote_count === 0, L("it is live at once"));
  const builders1 = (await db.query("select member_id, is_owner from public.project_builders where project_id = $1 order by is_owner desc", [row1.id])).rows;
  check(builders1.length === 2 && builders1[0].member_id === pat && builders1[0].is_owner && builders1[1].member_id === cleo && !builders1[1].is_owner, L("the poster is the owner, the co-builder is a builder"));
  check(ok(await add("nim", { title: "Minimal", tools: [], live: null, gh: null, desc: null })), L("only a name and a line are required"));
  check(ok(await add("pat", { gh: "https://github.com/pat", live: null })), L("a GitHub user link is accepted"));
  const bad = {
    "a one-letter name": { title: "x" }, "an 81-character name": { title: "x".repeat(81) }, "a 9-character line": { tagline: "too short" }, "a 141-character line": { tagline: "x".repeat(141) },
    "a 2001-character description": { desc: "x".repeat(2001) }, "nine tools": { tools: ["a", "b", "c", "d", "e", "f", "g", "h", "i"] }, "a 31-character tool": { tools: ["x".repeat(31)] },
    "a javascript: live link": { live: "javascript:alert(1)" }, "a data: live link": { live: "data:text/html,hi" }, "a live link with a space": { live: "https://example.com/a b" },
    "an http GitHub link": { gh: "http://github.com/pat/x" }, "a lookalike GitHub host": { gh: "https://github.com.evil.example/pat/x" }, "a GitHub link with a deep path": { gh: "https://github.com/pat/x/issues/1" },
    "a gitlab link as GitHub": { gh: "https://gitlab.com/pat/x" },
  };
  for (const [what, o] of Object.entries(bad)) check(err(await add("pat", o)), L(`${what} is refused`));
  check(ok(await add("nim", { live: "http://example.com/x" })), L("an http live link is accepted"));
  const tags = await add("pat", { tools: [" Claude ", "claude", "", "Next.js"] });
  check(ok(tags) && JSON.stringify((await db.query("select tools from public.projects where slug = $1", [slugOf(tags)])).rows[0].tools) === JSON.stringify(["Claude", "Next.js"]), L("tags are trimmed and de-duplicated"));
  for (const who of ["outsider", "guest"]) check(err(await add(who)), L(`${who} can't post`));
  check(err(await add("pat", { builders: [dan, dan, cleo, jo, "00000000-0000-4000-8000-0000000009ff"] })), L("an unknown co-builder is refused"));
  const nimId = (await db.query("select member_id from public.member_emails where email = $1", [P.nim.email])).rows[0].member_id;
  const faId = (await db.query("select member_id from public.member_emails where email = $1", [P.fay.email])).rows[0].member_id;
  const adId = (await db.query("select member_id from public.member_emails where email = $1", [P.admin.email])).rows[0].member_id;
  check(err(await add("pat", { builders: [cleo, dan, nimId, jo, faId, adId] })), L("more than 5 others is refused"));
  check(ok(await add("pat", { builders: [cleo, dan, nimId, jo, faId, pat] })), L("5 others (the poster named twice is ignored) is accepted"));
  await db.query("update public.members set status = 'inactive' where id = $1", [dan]);
  check(err(await add("pat", { builders: [dan] })), L("an inactive member can't be a co-builder"));
  await db.query("update public.members set status = 'active' where id = $1", [dan]);
  // daily limit: 6
  for (let i = 0; i < 6; i++) check(ok(await add("dan", { title: `Filler ${i}` })), L(`post ${i + 1} of 6 is fine`));
  const seventh = await add("dan", { title: "Too many" });
  check(err(seventh) && /too many projects today/.test(seventh.error), L("the seventh in a day is refused"));

  // ---- reading: members only ----------------------------------------------------------------------------------------------------
  const cards = await as("dan", "select * from public.project_cards()");
  check(ok(cards) && cards.rows.length > 5, L("a member reads the published projects"));
  const card1 = cards.rows.find((r) => r.slug === slug1);
  check(card1 && card1.builders.length === 2 && card1.builders[0].full_name === "Pat Projects" && card1.i_builder === false && card1.i_voted === false, L("a card shows its builders, owner first"));
  check(Object.keys(card1.builders[0]).sort().join() === "full_name,id,photo_url", L("a builder is only id, name and photo path (no email, no phone)"));
  check(!JSON.stringify(cards.rows).includes("@"), L("no email address appears anywhere in what members read"));
  for (const who of ["guest", "outsider"]) check(none(await as(who, "select * from public.project_cards()")), L(`${who} gets no project from project_cards`));
  check((await as("pat", "select * from public.project_cards($1)", [slug1])).rows[0].i_builder === true, L("a builder sees that they are one"));
  check((await as("dan", "select * from public.project_cards(null, $1)", [cleo])).rows.map((r) => r.slug).includes(slug1), L("a member's own projects are listed by member id (their profile)"));
  for (const t of ["projects", "project_builders", "project_votes", "project_uploads"]) {
    for (const who of ["guest", "outsider", "dan", "pat", "fay", "admin"]) check(none(await as(who, `select * from public.${t}`)), L(`${who} can't read ${t} directly`));
  }
  for (const who of ["guest", "dan", "pat"]) check(none(await as(who, "select * from public.project_reports")), L(`${who} can't read reports`));
  for (const sql of [
    "insert into public.projects (slug, title, tagline) values ('project-aaaaaaaaaa', 'Sneaky', 'A sneaky direct insert')",
    "update public.projects set title = 'Hacked'",
    "delete from public.projects",
    "insert into public.project_builders (project_id, member_id) select id, (select id from public.members limit 1) from public.projects limit 1",
    "update public.projects set vote_count = 99",
  ]) for (const who of ["guest", "dan", "pat"]) check(denied(await as(who, sql)), L(`${who} can't write directly: ${sql.slice(0, 40)}`));

  // ---- editing: every builder ---------------------------------------------------------------------------------------------------
  const id1 = row1.id;
  const UPD = "select public.project_update($1, $2, $3, $4, $5::text[], $6, $7, $8, $9::uuid[])";
  const upd = (who, id, o = {}) => as(who, UPD, [id, o.title ?? "StudyPlan 2", o.tagline ?? "Builds a better study plan.", o.desc ?? "More story.", o.tools ?? ["Claude Code"], o.live ?? "https://studyplan.example.com",
    o.gh ?? null, o.cover ?? null, o.builders ?? [cleo]]);
  check(ok(await upd("pat", id1)), L("the owner edits it"));
  check(ok(await upd("cleo", id1, { title: "StudyPlan by both" })), L("a co-builder edits it too"));
  check((await db.query("select title from public.projects where id = $1", [id1])).rows[0].title === "StudyPlan by both", L("the edit landed"));
  check(err(await upd("dan", id1)), L("another member can't edit it"));
  check(err(await upd("guest", id1)), L("a guest can't edit it"));
  check(err(await upd("pat", id1, { live: "javascript:x" })), L("an edit is checked like a post"));
  check(ok(await upd("cleo", id1, { builders: [cleo, dan] })), L("a co-builder may add another co-builder"));
  check((await db.query("select count(*)::int as n from public.project_builders where project_id = $1", [id1])).rows[0].n === 3, L("three builders now"));
  check(ok(await upd("pat", id1, { builders: [] })), L("the owner removes the co-builders"));
  check((await db.query("select count(*)::int as n, bool_or(is_owner) as o from public.project_builders where project_id = $1", [id1])).rows[0].n === 1, L("only the owner is left, and the owner can't be removed"));
  check(err(await upd("cleo", id1)), L("a removed co-builder can't edit any more"));
  await upd("pat", id1, { builders: [cleo] });

  // ---- hiding -----------------------------------------------------------------------------------------------------------------------
  check(err(await as("dan", "select public.project_set_status($1, 'hidden')", [id1])), L("another member can't hide it"));
  check(err(await as("pat", "select public.project_set_status($1, 'bogus')", [id1])), L("a bad status is refused"));
  check(ok(await as("cleo", "select public.project_set_status($1, 'hidden')", [id1])), L("a co-builder hides it"));
  check(none(await as("dan", "select * from public.project_cards($1)", [slug1])), L("a hidden project is gone for other members"));
  check(!none(await as("pat", "select * from public.project_cards($1)", [slug1])) && !none(await as("cleo", "select * from public.project_cards($1)", [slug1])), L("its builders still see it"));
  check(!none(await as("jo", "select * from public.project_cards($1)", [slug1])), L("the tools job sees it"));
  check(err(await as("pat", "select public.project_set_status($1, 'published')", [id1])), L("a builder can't show it again (that is the tools job)"));
  check(ok(await as("fay", "select public.project_set_status($1, 'published')", [id1])), L("a founder shows it again"));

  // ---- likes and reports -------------------------------------------------------------------------------------------------------------
  const vote = (who) => as(who, "select public.project_toggle_vote($1) as v", [id1]);
  check(ok(await vote("dan")) && (await db.query("select vote_count from public.projects where id = $1", [id1])).rows[0].vote_count === 1, L("a member likes it once"));
  check((await as("dan", "select i_voted from public.project_cards($1)", [slug1])).rows[0].i_voted === true, L("and sees their like"));
  check((await vote("dan")).rows[0].v.voted === false && (await db.query("select vote_count from public.projects where id = $1", [id1])).rows[0].vote_count === 0, L("the second press takes it back"));
  await vote("dan");
  await vote("nim");
  check((await db.query("select vote_count from public.projects where id = $1", [id1])).rows[0].vote_count === 2, L("two members, two likes"));
  for (const who of ["guest", "outsider"]) check(err(await vote(who)), L(`${who} can't like`));
  const REP = (who, kind = "broken_link", reason = null) => as(who, "select public.project_report($1, $2, $3)", [id1, kind, reason]);
  check(ok(await REP("dan", "spam", "looks like an ad")), L("a member reports it"));
  check(ok(await REP("dan", "other")) && (await db.query("select count(*)::int as n from public.project_reports where member_id = $1", [dan])).rows[0].n === 1, L("a second report from the same member replaces the first"));
  check(err(await REP("dan", "bogus")) && err(await REP("dan", "other", "x".repeat(301))), L("a bad kind or a long reason is refused"));
  for (const who of ["guest", "outsider"]) check(err(await REP(who)), L(`${who} can't report`));
  check(none(await as("dan", "select * from public.project_reports")) && none(await as("pat", "select * from public.project_reports")), L("members (even the builder) can't read reports"));
  check(!none(await as("jo", "select * from public.project_reports")) && !none(await as("fay", "select * from public.project_reports")), L("the tools job and founders read reports"));
  check((await as("jo", "select open_reports from public.project_cards($1)", [slug1])).rows[0].open_reports === 1 && (await as("pat", "select open_reports from public.project_cards($1)", [slug1])).rows[0].open_reports === 0, L("the open count is shown to the job only"));
  check(err(await as("dan", "select public.project_resolve_reports($1)", [id1])) && err(await as("pat", "select public.project_resolve_reports($1)", [id1])), L("members can't clear reports"));
  check(ok(await as("jo", "select public.project_resolve_reports($1)", [id1])) && (await as("jo", "select open_reports from public.project_cards($1)", [slug1])).rows[0].open_reports === 0, L("the job clears them"));
  check(ok(await as("jo", "select public.project_update($1, 'Edited by job', 'Edited by the tools job.', null, '{}', null, null, null, $2::uuid[])", [id1, [cleo]])), L("the tools job edits any project"));

  // ---- covers -------------------------------------------------------------------------------------------------------------------------
  const start = (who, ext = "jpg") => as(who, "select public.project_upload_start($1) as p", [ext]);
  const up = (who, name) => as(who, "insert into storage.objects (bucket_id, name) values ('project-covers', $1)", [name]);
  const bucket = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'project-covers'")).rows[0];
  check(bucket.public === false && Number(bucket.file_size_limit) === 3145728 && bucket.allowed_mime_types.join() === "image/jpeg,image/png,image/webp", L("the bucket is private, 3 MB, jpeg / png / webp only"));
  const p1 = (await start("pat")).rows[0].p;
  check(/^[0-9a-f-]{36}\.jpg$/.test(p1), L("an issued name is a uuid and the extension, no member id"));
  for (const bad of ["gif", "svg", "html", "jpeg", "../x"]) check(err(await start("pat", bad)), L(`cover type ${bad} is refused`));
  for (const who of ["guest", "outsider"]) check(err(await start(who)), L(`${who} can't ask for a cover name`));
  check(ok(await up("pat", p1)), L("the member uploads exactly the name they were issued"));
  check(denied(await up("dan", (await start("pat", "png")).rows[0].p)), L("another member can't upload a name issued to someone else"));
  check(denied(await up("pat", "11111111-1111-4111-8111-111111111111.jpg")), L("nor a name nobody issued"));
  check(denied(await up("guest", p1)) && denied(await up("outsider", p1)), L("guests and non-members can't upload"));
  for (let issued = 2; issued < 6; issued++) await start("pat");
  const over = await start("pat");
  check(err(over) && /too many uploads today/.test(over.error), L("the 7th name in a day is refused"));
  const withCover = await add("pat", { title: "With a cover", cover: p1 });
  check(ok(withCover), L("a project with its own uploaded cover is accepted"));
  const coverId = (await db.query("select id from public.projects where slug = $1", [slugOf(withCover)])).rows[0].id;
  check(err(await add("pat", { cover: p1 })), L("a cover already used by another project is refused"));
  const pd = (await start("dan")).rows[0].p;
  check(err(await add("pat", { title: "Stolen", cover: pd })), L("a name issued to another member is refused"));
  check(err(await add("pat", { title: "Phantom", cover: "22222222-2222-4222-8222-222222222222.jpg" })), L("a name that was never uploaded is refused"));
  check(err(await add("pat", { title: "Traversal", cover: "../etc/passwd" })), L("a path that isn't a uuid name is refused"));
  const listed = (who) => as(who, "select name from storage.objects where bucket_id = 'project-covers'");
  check(ok(await listed("dan")) && (await listed("dan")).rows.some((r) => r.name === p1), L("a member reads covers"));
  check(none(await listed("guest")) && none(await listed("outsider")), L("guests and non-members read no cover"));
  // Who may read which cover (security M1): published project's cover, builders, the uploader, the tools job; not the rest.
  const sees = async (who, name) => (await listed(who)).rows?.some((r) => r.name === name) === true;
  const signs = async (who, name) => !none(await as(who, "select name from storage.objects where bucket_id = 'project-covers' and name = $1", [name]));
  check((await sees("nim", p1)) && (await signs("nim", p1)), L("another member reads and signs the cover of a published project"));
  const pLoose = (await start("dan")).rows[0].p;
  check(ok(await up("dan", pLoose)), L("dan uploads a file and attaches it to nothing"));
  check(!(await sees("nim", pLoose)) && !(await signs("nim", pLoose)), L("another member can't read or sign an unattached file they didn't upload"));
  check((await sees("dan", pLoose)) && (await sees("jo", pLoose)), L("the uploader and the tools job read it"));
  check(ok(await as("pat", "select public.project_set_status($1, 'hidden')", [coverId])), L("a builder hides the project that has the cover"));
  check(!(await sees("nim", p1)) && !(await signs("nim", p1)) && !(await sees("dan", p1)), L("members can't read or sign the cover of a hidden project"));
  check((await sees("pat", p1)) && (await signs("pat", p1)), L("its builder still reads it"));
  check((await sees("jo", p1)) && (await sees("fay", p1)), L("the tools job and founders read it"));
  check(ok(await as("jo", "select public.project_set_status($1, 'published')", [coverId])) && (await sees("nim", p1)), L("shown again, members read the cover again"));
  const pNew = (await start("cleo")).rows[0].p;
  await up("cleo", pNew);
  const swap = await as("cleo", UPD, [coverId, "With a cover", "Now edited by a co-builder.", null, [], null, null, pNew, [cleo]]);
  check(err(swap), L("a co-builder who is not on the project can't swap its cover"));
  await as("pat", "select public.project_update($1, 'With a cover', 'Now with a co-builder added.', null, '{}', null, null, $2, $3::uuid[])", [coverId, p1, [cleo]]);
  const swap2 = await as("cleo", UPD, [coverId, "With a cover", "Now edited by a co-builder.", null, [], null, null, pNew, [cleo]]);
  check(ok(swap2) && JSON.stringify(Object.values(swap2.rows[0])[0]) === JSON.stringify([p1]), L("a co-builder replaces the cover and gets the old file name back"));
  const del = (who, name) => as(who, "delete from storage.objects where bucket_id = 'project-covers' and name = $1", [name]);
  check(denied(await del("dan", p1)) && denied(await del("guest", p1)), L("another member or a guest can't delete a cover"));
  check(!denied(await del("pat", p1)), L("the uploader deletes their file"));
  check(!denied(await del("jo", pNew)), L("the tools job deletes any file"));
  check(none(await as("pat", "select * from public.project_uploads")), L("nobody reads project_uploads"));
  check(err(await as("dan", "select public.project_image_ok($1, 'x', null)", [dan])) && err(await as("dan", "select public.project_builders_ok($1, '{}')", [dan])), L("internal helpers aren't callable by members"));
  check((await as("pat", "select public.project_upload_mine($1) as m", [pNew])).rows[0].m === false && (await as("cleo", "select public.project_upload_mine($1) as m", [pNew])).rows[0].m === true, L("project_upload_mine answers only for the caller"));

  // ---- taking the job back ----------------------------------------------------------------------------------------------------------------
  check(ok(await as("admin", "select public.admin_set_job($1, 'tools', false)", [jo])), L("the owner takes the job back"));
  check(err(await as("jo", "select public.project_resolve_reports($1)", [id1])), L("then jo can't clear reports"));
  check(err(await upd("jo", id1)), L("nor edit another member's project"));
  check(none(await as("jo", "select * from public.project_reports")), L("nor read reports"));
}
