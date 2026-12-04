// The Toolbox: supabase/migrations/20261205120000_toolbox.sql (DECISIONS 04.12). Run by
// scripts/check-db.mjs last, reusing earlier personas: fay (a founder), admin (the site owner),
// mia (material job), nim (a listed member), outsider and guest; plus tia (a fresh member who adds
// tools), ted (a fresh member) and tas (a fresh member who gets the 'tools' job from a founder).
// All names are made up.
//
// What must hold:
//   * guests read published items only, every column except added_by (the member id); "added by" is a
//     short display name; guests and non-members write nothing;
//   * a member adds an item (live at once; max 8 a day; fields checked: kind, level, 1-3 known topics,
//     lengths, http(s) links only, a tool needs an install text or a source), edits and hides their
//     own, saves, votes once, reports once; they read only their own saves and votes; nobody writes a
//     table directly;
//   * the 'tools' job (and founders, the owner) edits or hides any item, reads hidden items and every
//     report, clears reports; nothing else; others get nothing; taking the job back takes it away.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
  tia: { id: "00000000-0000-4000-8000-0000000007a1", email: "tia.tools@club.test", name: "Tia Toolsmith" },
  ted: { id: "00000000-0000-4000-8000-0000000007a2", email: "ted.tools@club.test", name: "Ted" },
  tas: { id: "00000000-0000-4000-8000-0000000007a3", email: "tas.tools@club.test", name: "Tas Toolsjob" },
  uma: { id: "00000000-0000-4000-8000-0000000007a4", email: "uma.images@club.test", name: "Uma Images" },
};

export async function runToolboxChecks(db, check) {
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
  const L = (s) => `toolbox: ${s}`;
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
  const tia = await addMember(P.tia);
  const ted = await addMember(P.ted);
  const tas = await addMember(P.tas);
  const uma = await addMember(P.uma);
  const nim = await memberOf(P.nim.email);

  const ADD = `select public.tool_add($1, $2, $3, $4::text[], $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`;
  const add = (who, o = {}) => {
    const g = (k, d) => (k in o ? o[k] : d);
    return as(who, ADD, [
      g("kind", "skill"), g("title", "UI review helper"), g("why", "Reads a screen and lists contrast and spacing problems."),
      g("topics", ["ui-ux"]), g("level", "beginner"), g("example", "HIGH low contrast on button"), g("install", "claude plugin install ui-review"),
      g("source", "https://github.com/example/ui-review"), g("bpath", null), g("apath", null), g("btext", null), g("atext", null),
      g("repo", null), g("stars", null), g("license", null), g("pushed", null),
    ]);
  };

  // ---- adding -----------------------------------------------------------------------------------------------------------
  const first = await add("tia", { repo: "example/ui-review", stars: 120, license: "MIT", pushed: "2026-11-20T10:00:00Z" });
  check(ok(first) && /^tool-[0-9a-f]{10}$/.test(Object.values(first.rows[0])[0]), L("a member adds a tool and gets its slug"));
  const slug1 = Object.values(first.rows[0])[0];
  const row1 = (await db.query("select * from public.tools where slug = $1", [slug1])).rows[0];
  check(row1.status === "published" && row1.added_by === tia && row1.added_by_name === "Tia T." && row1.gh_stars === 120 && row1.gh_license === "MIT" && row1.vote_count === 0,
    L("it is live at once, shows 'Tia T.' (first name and initial), and keeps the GitHub numbers"));
  check((await db.query("select added_by_name from public.tools where slug = $1", [(await add("ted").then((r) => Object.values(r.rows[0])[0]))])).rows[0].added_by_name === "Ted", L("a one-word name is shown as it is"));
  const noRepo = await add("tia", { stars: 999, license: "GPL", pushed: "2026-01-01T00:00:00Z", repo: null });
  const rowNo = (await db.query("select gh_stars, gh_license, gh_pushed_at, gh_checked_at from public.tools where slug = $1", [Object.values(noRepo.rows[0])[0]])).rows[0];
  check(rowNo.gh_stars === null && rowNo.gh_license === null && rowNo.gh_pushed_at === null && rowNo.gh_checked_at === null, L("GitHub numbers are dropped when there is no repo"));
  check(ok(await add("nim", { kind: "lesson", install: null, source: null, example: "Step 1: open the file. Step 2: ask." })), L("a lesson needs no install text or source"));
  check(ok(await add("fay")), L("a founder adds as a member too"));

  const bad = {
    "a bad kind": { kind: "app" }, "a bad level": { level: "expert" }, "no topic": { topics: [] }, "four topics": { topics: ["ui-ux", "writing", "research", "other"] },
    "an unknown topic": { topics: ["crypto"] }, "a one-letter title": { title: "x" }, "a blank title": { title: "   " }, "an 81-character title": { title: "x".repeat(81) },
    "a too-short why": { why: "short" }, "a 401-character why": { why: "x".repeat(401) }, "a 601-character example": { example: "x".repeat(601) },
    "a 501-character install text": { install: "x".repeat(501) }, "a javascript: link": { source: "javascript:alert(1)" }, "a data: link": { source: "data:text/html,hi" },
    "a link with a space": { source: "https://example.com/a b" }, "a link with a quote": { source: 'https://example.com/"x' }, "a link with an angle bracket": { source: "https://example.com/<x>" },
    "a tool with neither install text nor source": { install: null, source: null }, "a bad repo name": { repo: "not a repo", stars: 1 },
  };
  for (const [what, o] of Object.entries(bad)) check(err(await add("tia", o)), L(`${what} is refused`));
  check(ok(await add("tia", { source: "http://example.com/x" })), L("an http link is accepted too"));
  for (const who of ["outsider", "guest"]) check(err(await add(who)), L(`${who} can't add`));
  check(err(await as("mia", ADD, ["skill", "x y", "long enough why text", ["other"], "beginner", null, "cmd", null, null, null, null, null, null, null, null, null])) === false, L("a material-job member is a member and may add"));

  // The daily limit: 8 in 24 hours. tia has added 3 above (+1 http, so 4); fill up.
  const have = (await db.query("select count(*)::int as n from public.tools where added_by = $1", [tia])).rows[0].n;
  for (let i = have; i < 8; i++) check(ok(await add("tia", { title: `Filler ${i}` })), L(`add ${i + 1} of 8 is fine`));
  const ninth = await add("tia", { title: "Too many" });
  check(err(ninth) && /too many tools today/.test(ninth.error), L("the ninth in a day is refused"));

  // ---- reading ------------------------------------------------------------------------------------------------------------
  const pub = await as("guest", "select slug, added_by_name, vote_count from public.tools");
  check(ok(pub) && pub.rows.length > 5, L("a guest reads published items"));
  check(err(await as("guest", "select added_by from public.tools")), L("a guest can't read added_by (the member id)"));
  check(err(await as("guest", "select * from public.tools")), L("a guest can't select * (it includes added_by)"));
  for (const t of ["tool_saves", "tool_votes", "tool_reports"]) check(err(await as("guest", `select * from public.${t}`)), L(`a guest can't read ${t}`));
  check(ok(await as("outsider", "select slug from public.tools")), L("a signed-in non-member reads the published list too (it is public)"));

  // ---- editing and hiding: the owner -------------------------------------------------------------------------------------------
  const id1 = row1.id;
  const UPD = `select public.tool_update($1, $2, $3, $4, $5::text[], $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`;
  const upd = (who, id, o = {}) =>
    as(who, UPD, [id, o.kind ?? "plugin", o.title ?? "UI review helper v2", o.why ?? "Reads a screen and lists the problems it finds.", o.topics ?? ["ui-ux", "app-review"], o.level ?? "intermediate",
      o.example ?? "ex", o.install ?? "cmd", o.source ?? "https://github.com/example/ui-review", o.bpath ?? null, o.apath ?? null, o.btext ?? null, o.atext ?? null,
      o.repo ?? null, o.stars ?? null, o.license ?? null, o.pushed ?? null]);
  check(ok(await upd("tia", id1)), L("the owner edits their item"));
  const after = (await db.query("select title, kind, level, topics, added_by, status, gh_repo from public.tools where id = $1", [id1])).rows[0];
  check(after.title === "UI review helper v2" && after.kind === "plugin" && after.added_by === tia && after.status === "published" && after.gh_repo === null, L("the edit changed the fields, not the owner or the status"));
  check(err(await upd("ted", id1)), L("another member can't edit it"));
  check(err(await upd("guest", id1)), L("a guest can't edit it"));
  check(err(await upd("tia", id1, { source: "javascript:x" })), L("an edit is checked like an add"));
  check(err(await as("ted", "select public.tool_set_status($1, 'hidden')", [id1])), L("another member can't hide it"));
  check(err(await as("tia", "select public.tool_set_status($1, 'bogus')", [id1])), L("a bad status is refused"));
  check(ok(await as("tia", "select public.tool_set_status($1, 'hidden')", [id1])), L("the owner hides their own item"));
  check(none(await as("guest", "select slug from public.tools where id = $1", [id1])), L("a hidden item is gone for guests"));
  check(none(await as("ted", "select slug from public.tools where id = $1", [id1])), L("and for other members"));
  check(!none(await as("tia", "select slug from public.tools where id = $1", [id1])), L("the owner still sees it (hidden)"));
  check(err(await as("tia", "select public.tool_set_status($1, 'published')", [id1])), L("the owner can't un-hide it (that is the tools job)"));
  check(ok(await as("fay", "select public.tool_set_status($1, 'published')", [id1])), L("a founder shows it again"));

  // ---- saves and votes ---------------------------------------------------------------------------------------------------------
  check((await as("ted", "select public.tool_toggle_save($1) as saved", [id1])).rows?.[0]?.saved === true, L("a member saves an item"));
  check((await as("ted", "select public.tool_toggle_save($1) as saved", [id1])).rows?.[0]?.saved === false, L("the same call un-saves it"));
  await as("ted", "select public.tool_toggle_save($1)", [id1]);
  check((await as("ted", "select tool_id from public.tool_saves")).rows.length === 1, L("a member reads their own save"));
  check(none(await as("nim", "select * from public.tool_saves")), L("another member reads none of it"));
  const v1 = await as("ted", "select public.tool_toggle_vote($1) as r", [id1]);
  const v2 = await as("nim", "select public.tool_toggle_vote($1) as r", [id1]);
  check(v1.rows[0].r.voted === true && v1.rows[0].r.count === 1 && v2.rows[0].r.count === 2, L("votes count one per member"));
  const v3 = await as("ted", "select public.tool_toggle_vote($1) as r", [id1]);
  check(v3.rows[0].r.voted === false && v3.rows[0].r.count === 1, L("voting again takes the vote back (still one per member)"));
  check((await db.query("select vote_count from public.tools where id = $1", [id1])).rows[0].vote_count === 1, L("the count on the row follows"));
  check((await as("guest", "select vote_count from public.tools where id = $1", [id1])).rows[0].vote_count === 1, L("a guest reads the count"));
  for (const who of ["guest", "outsider"]) {
    check(err(await as(who, "select public.tool_toggle_save($1)", [id1])), L(`${who} can't save`));
    check(err(await as(who, "select public.tool_toggle_vote($1)", [id1])), L(`${who} can't vote`));
  }
  check(err(await as("ted", "select public.tool_toggle_vote('00000000-0000-4000-8000-000000000999')")), L("no vote on an unknown item"));
  check(none(await as("ted", "select * from public.tool_votes where member_id <> $1", [ted])), L("a member reads only their own votes"));

  // ---- reports ----------------------------------------------------------------------------------------------------------------------
  const REP = "select public.tool_report($1, 'spam', $2)";
  check(ok(await as("ted", "select public.tool_report($1, 'broken_link', $2)", [id1, "looks like spam"])), L("a member reports an item with a kind and a note"));
  check(ok(await as("ted", REP, [id1, "still spam, new reason"])), L("a second report from the same member replaces the first"));
  check((await db.query("select count(*)::int as n from public.tool_reports where tool_id = $1", [id1])).rows[0].n === 1, L("still one report each"));
  check(ok(await as("nim", REP, [id1, "broken link"])), L("a second member reports"));
  check(ok(await as("ted", REP, [id1, "   "])), L("a report with no note is fine (the kind is enough)"));
  check(err(await as("ted", "select public.tool_report($1, 'nonsense', 'x')", [id1])), L("an unknown report kind is refused"));
  check(err(await as("ted", REP, [id1, "x".repeat(301)])), L("a 301-character reason is refused"));
  for (const who of ["guest", "outsider"]) check(err(await as(who, REP, [id1, "x"])), L(`${who} can't report`));
  for (const who of ["ted", "nim", "tia", "mia", "outsider", "guest"]) check(none(await as(who, "select * from public.tool_reports")), L(`${who} can't read reports`));

  // ---- the tools job ------------------------------------------------------------------------------------------------------------------
  for (const who of ["tas", "mia", "nim", "ted"]) check(err(await as(who, "select public.admin_set_job($1, 'tools', true)", [tas])), L(`${who} can't hand out the job`));
  check(ok(await as("fay", "select public.admin_set_job($1, 'tools', true)", [tas])), L("a founder gives the tools job"));
  check((await as("tas", "select tools from public.my_admin_access()")).rows[0].tools === true, L("my_admin_access says so"));
  check((await as("ted", "select tools from public.my_admin_access()")).rows[0].tools === false, L("and says no to others"));
  check((await as("fay", "select tools from public.my_admin_access()")).rows[0].tools === true, L("founders hold it too"));
  check((await as("tas", "select count(*)::int as n from public.tool_reports")).rows[0].n === 2, L("the job reads every report"));
  check((await as("tas", "select kind from public.tool_reports order by created_at")).rows.every((r) => ["spam", "broken_link"].includes(r.kind)), L("with their kinds"));
  check(ok(await upd("tas", id1, { title: "Edited by admin" })), L("the job edits any item"));
  check(ok(await as("tas", "select public.tool_set_status($1, 'hidden')", [id1])), L("the job hides any item"));
  check(!none(await as("tas", "select slug from public.tools where id = $1", [id1])), L("and still reads the hidden item"));
  check(ok(await as("tas", "select public.tool_set_status($1, 'published')", [id1])), L("and shows it again"));
  check(ok(await as("tas", "select public.tool_resolve_reports($1)", [id1])), L("the job clears the reports"));
  check((await db.query("select count(*)::int as n from public.tool_reports where handled_at is null")).rows[0].n === 0, L("none stay open"));
  for (const who of ["ted", "mia", "nim", "outsider", "guest"]) check(err(await as(who, "select public.tool_resolve_reports($1)", [id1])), L(`${who} can't clear reports`));
  // Nothing else.
  check(none(await as("tas", "select * from public.attendance")), L("the job reads no attendance"));
  check(denied(await as("tas", "update public.events set title_en = 'x'")), L("the job can't edit meetings"));
  check(none(await as("tas", "select * from public.member_emails")), L("the job reads no emails"));
  // No direct writes for anyone.
  for (const who of ["tas", "tia", "fay", "admin", "ted"]) {
    check(denied(await as(who, "update public.tools set title = 'hax'")), L(`${who} can't update tools directly`));
    check(denied(await as(who, "delete from public.tools")), L(`${who} can't delete tools directly`));
    check(denied(await as(who, "insert into public.tools (slug, kind, topics, level, title, why, install_text, added_by_name) values ('tool-direct0001','skill','{other}','beginner','Direct','direct insert here','cmd','x')")), L(`${who} can't insert tools directly`));
    check(denied(await as(who, "insert into public.tool_votes (member_id, tool_id) values ($1, $2)", [ted, id1])), L(`${who} can't write votes directly`));
    check(denied(await as(who, "insert into public.tool_saves (member_id, tool_id) values ($1, $2)", [ted, id1])), L(`${who} can't write saves directly`));
    check(denied(await as(who, "update public.tool_reports set handled_at = null")), L(`${who} can't change reports directly`));
    check(denied(await as(who, "insert into public.tool_reports (tool_id, member_id, reason) values ($1, $2, 'x')", [id1, ted])), L(`${who} can't insert reports directly`));
  }
  check(err(await as("ted", "select public.tool_display_name($1)", [nim])), L("the name helper isn't callable by members"));

  // ---- the author left: nobody owns it, only the job may change it (security M1) ----------------------------------------------------
  await db.query(
    "insert into public.tools (slug, kind, topics, level, title, why, install_text, added_by, added_by_name) values ('tool-orphan0001', 'skill', '{other}', 'beginner', 'Orphan', 'An item whose author left.', 'cmd', null, 'Gone')",
  );
  const orphan = (await db.query("select id from public.tools where slug = 'tool-orphan0001'")).rows[0].id;
  for (const who of ["nim", "ted", "tia", "mia"]) {
    const r = await as(who, "select public.tool_set_status($1, 'hidden')", [orphan]);
    check(err(r) && /admins only/.test(r.error), L(`${who} can't hide an item with no owner`));
  }
  check(ok(await as("tas", "select public.tool_set_status($1, 'hidden')", [orphan])), L("the tools job can hide it"));
  await db.query("delete from public.tools where id = $1", [orphan]);

  // ---- the GitHub numbers are tied to the link (security M2) ----------------------------------------------------------------------
  const gh = (o) => add("ted", { repo: "anthropics/claude-code", stars: 100, license: "MIT", pushed: "2026-11-01T00:00:00Z", source: "https://github.com/anthropics/claude-code", ...o });
  check(ok(await gh({})), L("repo and link agree: accepted"));
  check(ok(await gh({ source: "https://www.github.com/Anthropics/Claude-Code.git" })), L("same repo with www, other case and .git: accepted"));
  check(ok(await gh({ source: "https://github.com/anthropics/claude-code/" })), L("same repo with a trailing slash: accepted"));
  for (const [what, o] of Object.entries({
    "a famous repo next to a link elsewhere": { source: "https://evil.example/anthropics/claude-code" },
    "a famous repo next to another repo": { source: "https://github.com/someone/else" },
    "a repo with no link at all": { source: null, install: "cmd" },
    "a lookalike host": { source: "https://github.com.evil.example/anthropics/claude-code" },
    "a longer path after the repo": { source: "https://github.com/anthropics/claude-code/issues" },
    "../.. as the repo": { repo: "../..", source: "https://github.com/../.." },
    ". as the owner": { repo: "./x", source: "https://github.com/./x" },
    "a leading dot in the name": { repo: "a/.hidden", source: "https://github.com/a/.hidden" },
  })) check(err(await gh(o)), L(`${what} is refused`));
  const big = await gh({ stars: 99999999999, source: "https://github.com/anthropics/claude-code" });
  check(err(big) || (await db.query("select max(gh_stars) as m from public.tools where added_by = $1", [ted])).rows[0].m <= 10000000, L("stars are clamped to 10,000,000"));
  const future = await gh({ pushed: "2099-01-01T00:00:00Z" });
  check(ok(future) && (await db.query("select count(*)::int as n from public.tools where gh_pushed_at > now()")).rows[0].n === 0, L("a last-update in the future is clamped to now"));

  // ---- before / after images (DECISIONS 04.12) --------------------------------------------------------------------------------------
  const start = (who, ext = "jpg") => as(who, "select public.tool_upload_start($1) as p", [ext]);
  const up = (who, name) => as(who, "insert into storage.objects (bucket_id, name) values ('tool-images', $1)", [name]);
  const bucket = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'tool-images'")).rows[0];
  check(bucket.public === true && Number(bucket.file_size_limit) === 5242880 && bucket.allowed_mime_types.join() === "image/jpeg,image/png,image/webp", L("the bucket is public, 5 MB, jpeg / png / webp only"));
  const p1 = (await start("uma")).rows[0].p;
  const p2 = (await start("uma", "png")).rows[0].p;
  check(/^[0-9a-f-]{36}\.jpg$/.test(p1) && /^[0-9a-f-]{36}\.png$/.test(p2), L("an issued name is a uuid and the extension, with no member id in it"));
  for (const bad of ["gif", "svg", "html", "jpeg", "../x"]) check(err(await start("uma", bad)), L(`upload type ${bad} is refused`));
  for (const who of ["guest", "outsider"]) check(err(await start(who)), L(`${who} can't ask for an upload name`));
  check(ok(await up("uma", p1)) && ok(await up("uma", p2)), L("a member uploads exactly the names they were issued"));
  check(denied(await up("ted", (await start("uma", "webp")).rows[0].p)), L("another member can't upload a name issued to someone else"));
  check(denied(await up("uma", "11111111-1111-4111-8111-111111111111.jpg")), L("nor a name nobody issued"));
  check(denied(await up("uma", "folder/" + p1)), L("nor a name with a folder"));
  check(denied(await up("guest", p1)), L("a guest can't upload"));
  check(denied(await up("outsider", p1)), L("a signed-in non-member can't upload"));
  // 12 names a day
  let issued = 3;
  for (; issued < 12; issued++) await start("uma");
  const over = await start("uma");
  check(err(over) && /too many uploads today/.test(over.error), L("the 13th name in a day is refused"));

  // Registering the images on an item.
  const IMG = (o) => add("uma", { title: "With pictures", bpath: p1, apath: p2, ...o });
  const withImg = await IMG({});
  check(ok(withImg), L("an item with a before and an after image is accepted"));
  const imgSlug = Object.values(withImg.rows[0])[0];
  check(err(await IMG({ bpath: p1, apath: null })), L("one image without the other is refused"));
  check(err(await IMG({ bpath: p1, apath: p1 })), L("the same file as before and after is refused"));
  check(err(await IMG({ bpath: p1, apath: p2 })), L("a file already used by another item is refused"));
  const p3 = (await start("ted")).rows[0].p;
  check(err(await add("uma", { bpath: p3, apath: p3 })), L("a name issued to another member is refused"));
  check(err(await add("uma", { bpath: "22222222-2222-4222-8222-222222222222.jpg", apath: "33333333-3333-4333-8333-333333333333.jpg" })), L("a name that was never uploaded is refused"));
  await db.query("insert into public.tool_uploads (path, member_id) values ('44444444-4444-4444-8444-444444444444.jpg', $1), ('55555555-5555-4555-8555-555555555555.jpg', $1)", [uma]);
  check(err(await add("uma", { bpath: "44444444-4444-4444-8444-444444444444.jpg", apath: "55555555-5555-4555-8555-555555555555.jpg" })), L("a name that is issued but whose file isn't in the bucket is refused"));
  check(err(await add("uma", { bpath: "../etc/passwd", apath: "x.png" })), L("a path that isn't a uuid name is refused"));
  check(ok(await add("uma", { title: "Texts only", btext: "Before: three clicks", atext: "After: one" })), L("two short texts instead of images are accepted"));
  check(err(await add("uma", { btext: "only before" })), L("one text without the other is refused"));
  check(err(await add("uma", { btext: "x".repeat(301), atext: "y" })), L("a 301-character text is refused"));
  check(err(await add("uma", { bpath: p1, apath: p2, btext: "a", atext: "b", title: "Both kinds" })), L("images and texts together are refused"));

  // Reading: guests see the files of published items, not of hidden ones or other uploads.
  const listed = (who) => as(who, "select name from storage.objects where bucket_id = 'tool-images'");
  const g = await listed("guest");
  check(ok(g) && g.rows.map((r) => r.name).sort().join() === [p1, p2].sort().join(), L("a guest sees the files of published items only"));
  check((await listed("ted")).rows.some((r) => r.name === p1), L("a member also sees published items' files"));
  check(await as("nim", "select name from storage.objects where bucket_id = 'tool-images' and name = $1", [p3]).then((r) => (r.rows ?? []).length === 0), L("another member doesn't see ted's unused upload"));
  const imgId = (await db.query("select id from public.tools where slug = $1", [imgSlug])).rows[0].id;
  check(ok(await as("uma", "select public.tool_set_status($1, 'hidden')", [imgId])), L("the owner hides the item with images"));
  check(none(await listed("guest")), L("then a guest lists none of its files"));
  check(ok(await as("fay", "select public.tool_set_status($1, 'published')", [imgId])), L("a founder shows it again"));

  // Replacing an image returns the old name so the site can remove the file.
  const p4 = (await db.query("select path from public.tool_uploads where member_id = $1 and path not in ($2, $3) limit 1", [uma, p1, p2])).rows[0].path;
  await up("uma", p4);
  const swap = await upd("uma", imgId, { bpath: p4, apath: p2, source: null, install: "cmd" });
  check(ok(swap) && JSON.stringify(Object.values(swap.rows[0])[0]) === JSON.stringify([p1]), L("replacing the before image returns the old file name"));
  check(err(await upd("ted", imgId, { bpath: p4, apath: p2 })), L("another member can't change the images"));
  check(ok(await upd("tas", imgId, { bpath: p4, apath: p2, source: null, install: "cmd", title: "Edited with images kept" })), L("the job can edit an item and keep its images"));

  // Deleting files: the uploader, or the tools job.
  const del = (who, name) => as(who, "delete from storage.objects where bucket_id = 'tool-images' and name = $1", [name]);
  check(denied(await del("ted", p1)), L("another member can't delete a file"));
  check(denied(await del("guest", p1)), L("a guest can't delete a file"));
  check(!denied(await del("uma", p1)), L("the uploader deletes their file"));
  check(!denied(await del("fay", p2)), L("a founder (tools job) deletes any file"));
  for (const t of ["tool_uploads"]) for (const who of ["uma", "ted", "fay", "admin", "guest"]) check(none(await as(who, `select * from public.${t}`)), L(`${who} can't read ${t}`));
  check(err(await as("ted", "select public.tool_image_ok($1, 'x', null)", [ted])), L("the image check helper isn't callable by members"));
  check(ok(await as("uma", "select public.tool_upload_mine($1) as m", [p4])) && (await as("uma", "select public.tool_upload_mine($1) as m", [p4])).rows[0].m === true && (await as("ted", "select public.tool_upload_mine($1) as m", [p4])).rows[0].m === false, L("tool_upload_mine answers only for the caller"));

  // ---- taking the job back ----------------------------------------------------------------------------------------------------------
  check(ok(await as("admin", "select public.admin_set_job($1, 'tools', false)", [tas])), L("the owner takes the job back"));
  check(err(await as("tas", "select public.tool_resolve_reports($1)", [id1])), L("then tas can't clear reports"));
  check(err(await upd("tas", id1)), L("nor edit another member's item"));
  check(none(await as("tas", "select * from public.tool_reports")), L("nor read reports"));
}
