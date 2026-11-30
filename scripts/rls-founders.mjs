// Founders' tasks checks: supabase/migrations/20261130120000_founder_tasks.sql (DECISIONS 30.11).
// Run by scripts/check-db.mjs after the other RLS checks, whose personas it reuses (scripts/rls-m2.mjs):
// admin (the site owner since 20261130200000_admin_access: full admin access, NOT a founder; reads
// the board, read-only), outsider, spoofed, guest; plus fresh members of its own: fay and fox
// (founders, not admins), nim (a member, not a founder) and ed (role admin, no job: an editor).
//
// What must hold:
//   * only founders read the founders' tables; admins who aren't founders, members, outsiders, a
//     spoofed JWT and guests read nothing, the marks included;
//   * nobody writes the tables directly, founders included: every write is an RPC;
//   * only founders add or remove founders (DECISIONS 30.11, second row); admins can't, also not by
//     removing a founder's member row or changing their sign-in emails; the last founder stays;
//     every mark change is in the founders' history;
//   * every founder adds, edits, assigns, moves and deletes any task; owners are founders only;
//     every change is logged with who and what; a comment is deleted only by its author;
//   * founder_people() gives names (never emails) to founders only.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test", name: "Fay Founder" },
  fox: { id: "00000000-0000-4000-8000-0000000002f2", email: "fox@club.test", name: "Fox Founder" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test", name: "Nim Member" },
  ed: { id: "00000000-0000-4000-8000-0000000002f4", email: "ed@club.test", name: "Ed Editor" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  spoofed: { id: "00000000-0000-4000-8000-00000000000f", email: "fay@club.test" },
};

export async function runFounderChecks(db, check) {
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
  const memberId = {};
  for (const who of ["fay", "fox", "nim"]) {
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [P[who].id, P[who].email]);
    const r = await db.query(
      `with m as (insert into public.members (full_name) values ($1) returning id)
       insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m returning member_id`,
      [P[who].name, P[who].email],
    );
    memberId[who] = r.rows[0].member_id;
  }
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [P.ed.id, P.ed.email]);
  await db.query(
    `with m as (insert into public.members (full_name, role) values ($1, 'admin') returning id)
     insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m`,
    [P.ed.name, P.ed.email],
  );
  const adminMember = (await db.query("select member_id from public.member_emails where email = $1", [P.admin.email])).rows[0].member_id;
  const empty = (r) => !r.error && (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const isFounder = async (who) => (await as(who, "select public.is_founder() as f")).rows?.[0]?.f;
  const TABLES = ["founders", "founder_tasks", "founder_task_owners", "founder_task_comments", "founder_activity"];

  // ---- the mark: set once by SQL at launch, then only founders ----------------------------------
  // Launch: the owner inserts the first founder by member id (what the manager runs once).
  await db.query("insert into public.founders (member_id) values ($1)", [memberId.fay]);
  for (const who of ["admin", "nim", "outsider", "spoofed", "guest"]) {
    check(Boolean((await as(who, "select public.founder_set_founder($1, true)", [memberId.fox])).error), `founders: ${who} can't add a founder`);
    check(Boolean((await as(who, "select * from public.founder_member_choices()")).error), `founders: ${who} can't list members to add`);
  }
  check(denied(await as("admin", "insert into public.founders (member_id) values ($1)", [memberId.fox])), "founders: an admin can't insert a mark directly");
  check(denied(await as("fay", "insert into public.founders (member_id) values ($1)", [memberId.fox])), "founders: nor a founder (only through the logged RPC)");
  check(Boolean((await as("admin", "select public.admin_set_founder($1, true)", [memberId.fox])).error), "founders: there is no admin RPC for the mark");
  const choices = await as("fay", "select * from public.founder_member_choices()");
  const choiceNames = (choices.rows ?? []).map((r) => r.full_name);
  check(!choices.error && choiceNames.includes("Fox Founder") && !choiceNames.includes("Fay Founder"), `founders: a founder lists the members they can add, founders left out (${choices.error ?? choiceNames.length})`);
  check(!JSON.stringify(choices.rows ?? []).includes("@"), "founders: the list carries names only, never an email");
  const addFox = await as("fay", "select public.founder_set_founder($1, true)", [memberId.fox]);
  check(!addFox.error, `founders: a founder adds a founder (${addFox.error ?? "ok"})`);
  check(!(await as("fay", "select public.founder_set_founder($1, true)", [memberId.fox])).error, "founders: adding twice is a no-op");
  check((await isFounder("fay")) === true && (await isFounder("fox")) === true, "founders: fay and fox are founders");
  check((await isFounder("admin")) === false, "founders: an admin is NOT a founder unless marked");
  check((await isFounder("nim")) === false && (await isFounder("spoofed")) === false, "founders: a member and a spoofed JWT aren't founders");
  check(Boolean((await as("guest", "select public.is_founder()")).error), "founders: guests can't even ask");
  check(empty(await as("ed", "select member_id from public.founders")), "founders: an editor (admin role, no job) can't see who the founders are");
  check((await as("admin", "select member_id from public.founders")).rows?.length === 2, "founders: the site owner reads who the founders are (read-only)");
  const addedLog = await as("fay", "select actor_id, detail from public.founder_activity where action = 'founder_added'");
  check(addedLog.rows?.length === 1 && addedLog.rows[0].actor_id === memberId.fay && addedLog.rows[0].detail.member === memberId.fox, "founders: the addition is in the founders' history, with who did it");

  // ---- an admin can't get around it through the members list ----------------------------------
  check(Boolean((await as("admin", "insert into public.member_emails (email, member_id) values ('takeover@gmail.test', $1)", [memberId.fay])).error), "founders: an admin can't add their address to a founder's row (account takeover)");
  check(Boolean((await as("admin", "update public.member_emails set email = 'takeover@gmail.test' where member_id = $1", [memberId.fay])).error), "founders: an admin can't change a founder's sign-in email");
  check(Boolean((await as("admin", "update public.member_emails set member_id = $1 where email = $2", [memberId.fay, P.nim.email])).error), "founders: an admin can't move another address onto a founder");
  check(Boolean((await as("admin", "delete from public.member_emails where member_id = $1", [memberId.fox])).error), "founders: an admin can't remove a founder's emails");
  check(Boolean((await as("admin", "delete from public.members where id = $1", [memberId.fox])).error), "founders: an admin can't remove a founder from the club (and so from the founders)");
  check(Boolean((await as("admin", "update public.members set status = 'active' where id = $1", [memberId.fox])).error), "founders: an admin can't change a founder's status (tau-security F3)");
  check(!(await as("admin", "update public.members set full_name = 'Fox Founder' where id = $1", [memberId.fox])).error, "founders: other admin edits to a founder's row still work (the name)");
  check((await isFounder("fox")) === true, "founders: fox is still a founder after those attempts");
  // The allow-list (tau-security F2): the service role (launch SQL) passes; any other API role doesn't.
  await db.exec("set role service_role");
  let svc = null;
  try {
    await db.query("insert into public.member_emails (email, member_id) values ('fox.alt@gmail.test', $1)", [memberId.fox]);
    await db.query("delete from public.member_emails where email = 'fox.alt@gmail.test'");
  } catch (e) {
    svc = e.message;
  } finally {
    await db.exec("reset role");
  }
  check(svc === null, `founders: the service role (launch set-up) may change a founder's emails (${svc ?? "ok"})`);
  await db.exec("create role some_future_api_role nologin; grant insert on public.member_emails to some_future_api_role");
  await db.exec("set role some_future_api_role");
  let other = null;
  try {
    await db.query("insert into public.member_emails (email, member_id) values ('fox.alt2@gmail.test', $1)", [memberId.fox]);
  } catch (e) {
    other = e.message;
  } finally {
    await db.exec("reset role");
  }
  check(/permission denied for table member_emails/.test(other ?? ""), "founders: any other role is checked too (an allow-list, not a deny-list)");
  // F1: the refusal reads like any permission error, never names a founder or a reason.
  const refusal = await as("admin", "insert into public.member_emails (email, member_id) values ('probe@gmail.test', $1)", [memberId.fay]);
  check(/^permission denied for table member_emails$/.test(refusal.error ?? "") && !/founder/i.test(refusal.error ?? ""), `founders: the refusal is generic (${refusal.error})`);
  const nimAlt = await as("admin", "insert into public.member_emails (email, member_id) values ('nim.alt@gmail.test', $1)", [memberId.nim]);
  check(!nimAlt.error, `founders: admins still manage everyone else's emails (${nimAlt.error ?? "ok"})`);
  await as("admin", "delete from public.member_emails where email = 'nim.alt@gmail.test'");

  // ---- founders add, edit, assign, move ------------------------------------------------------
  const ev = (await db.query("select id from public.events order by starts_at limit 1")).rows[0]?.id ?? null;
  const create = (who, title, owners, due = null, event = null) =>
    as(who, "select public.founder_create_task($1, $2::uuid[], $3::date, $4::uuid) as id", [title, owners, due, event]);
  const t1r = await create("fay", "  לסגור חדר להרצאה  ", [memberId.fay, memberId.fox, memberId.fay], "2026-12-01", ev);
  check(!t1r.error && t1r.rows?.[0]?.id, `founders: a founder adds a task with two owners, a due date and an event (${t1r.error ?? "ok"})`);
  const t1 = t1r.rows?.[0]?.id;
  const row = (await as("fox", "select title, status::text, due_on::text, event_id, created_by from public.founder_tasks where id = $1", [t1])).rows?.[0];
  check(row?.title === "לסגור חדר להרצאה" && row?.status === "todo" && row?.due_on === "2026-12-01" && row?.created_by === memberId.fay, "founders: the other founder sees it: trimmed name, to do, due date, who added it");
  check((await as("fox", "select member_id from public.founder_task_owners where task_id = $1", [t1])).rows?.length === 2, "founders: owners de-duplicated (two)");

  const inCol = await as("fay", "select public.founder_create_task('בעמודה', $1::uuid[], null, null, 'doing') as id", [[memberId.fay]]);
  const inColRow = (await as("fay", "select status::text from public.founder_tasks where id = $1", [inCol.rows?.[0]?.id])).rows?.[0];
  check(!inCol.error && inColRow?.status === "doing", `founders: "new" in a column starts in that status (${inCol.error ?? inColRow?.status})`);
  await as("fay", "select public.founder_delete_task($1)", [inCol.rows?.[0]?.id]);
  check(Boolean((await create("fay", "x", [])).error), "founders: a task needs at least one owner");
  check(Boolean((await create("fay", "x", [memberId.nim])).error), "founders: a non-founder can't be an owner");
  check(Boolean((await create("fay", "x", [adminMember])).error), "founders: an admin who isn't a founder can't be an owner");
  check(Boolean((await create("fay", "   ", [memberId.fay])).error), "founders: a task needs a name");
  check(Boolean((await create("fay", "x", [memberId.fay], null, "00000000-0000-4000-8000-000000000999")).error), "founders: the event must exist");

  for (const who of ["admin", "ed", "nim", "outsider", "spoofed", "guest"]) {
    check(Boolean((await create(who, "spam", [memberId.fay])).error), `founders: ${who} can't add a task`);
    check(Boolean((await as(who, "select public.founder_set_status($1, 'done')", [t1])).error), `founders: ${who} can't move a task`);
    check(Boolean((await as(who, "select public.founder_update_task($1, 'x', $2::uuid[], null, null)", [t1, [memberId.fay]])).error), `founders: ${who} can't edit a task`);
    check(Boolean((await as(who, "select public.founder_delete_task($1)", [t1])).error), `founders: ${who} can't delete a task`);
    check(Boolean((await as(who, "select public.founder_add_comment($1, 'hi')", [t1])).error), `founders: ${who} can't comment`);
    if (who === "admin") continue; // the site owner reads names (below)
    check(Boolean((await as(who, "select * from public.founder_people()")).error), `founders: ${who} can't read the founders' names`);
  }
  const ownerPeople = await as("admin", "select full_name from public.founder_people()");
  check(!ownerPeople.error && (ownerPeople.rows ?? []).some((r) => r.full_name === "Fay Founder"), `founders: the site owner reads the founders' names (${ownerPeople.error ?? "ok"})`);
  check(Boolean((await as("admin", "select * from public.founder_member_choices()")).error), "founders: the site owner can't list members to make founders");
  check(Boolean((await as("admin", "select public.founder_set_founder($1, true)", [adminMember])).error), "founders: the site owner can't make themself a founder");

  const st = await as("fox", "select public.founder_set_status($1, 'doing')", [t1]);
  check(!st.error, `founders: the other founder moves it to in progress (${st.error ?? "ok"})`);
  const up = await as("fox", "select public.founder_update_task($1, 'לסגור חדר ומקרן', $2::uuid[], '2026-12-03', null)", [t1, [memberId.fox]]);
  check(!up.error, `founders: a founder renames, reassigns, moves the date and unlinks the event (${up.error ?? "ok"})`);
  const after = (await as("fay", "select title, status::text, due_on::text, event_id, updated_by from public.founder_tasks where id = $1", [t1])).rows?.[0];
  check(after?.title === "לסגור חדר ומקרן" && after?.status === "doing" && after?.due_on === "2026-12-03" && after?.event_id === null && after?.updated_by === memberId.fox, "founders: the edit is saved, with who changed it last");
  const owners = (await as("fay", "select member_id from public.founder_task_owners where task_id = $1", [t1])).rows?.map((r) => r.member_id);
  check(owners?.length === 1 && owners[0] === memberId.fox, "founders: the owners are replaced");
  const log = (await as("fay", "select actor_id, action, detail from public.founder_activity where task_id = $1 order by id", [t1])).rows ?? [];
  const actions = log.map((r) => r.action).join(",");
  check(actions === `created,status,renamed,due,${ev ? "event," : ""}owners`, `founders: who changed what is logged in order (${actions})`);
  check(log.find((r) => r.action === "status")?.detail?.to === "doing" && log.find((r) => r.action === "status")?.actor_id === memberId.fox, "founders: a status change says from, to and who");
  check(JSON.stringify(log.find((r) => r.action === "owners")?.detail?.removed) === JSON.stringify([memberId.fay]), "founders: an owners change says who was removed");
  const same = await as("fox", "select public.founder_update_task($1, 'לסגור חדר ומקרן', $2::uuid[], '2026-12-03', null)", [t1, [memberId.fox]]);
  const n = (await as("fay", "select count(*)::int as n from public.founder_activity where task_id = $1", [t1])).rows?.[0]?.n;
  check(!same.error && n === log.length, "founders: saving without changes logs nothing");

  // ---- no direct writes, founders included ----------------------------------------------------
  check(denied(await as("fay", "insert into public.founder_tasks (title) values ('x')")), "founders: no direct insert into tasks");
  check(denied(await as("fay", "update public.founder_tasks set status = 'done' where id = $1", [t1])), "founders: no direct update (the history can't be skipped)");
  check(denied(await as("fay", "delete from public.founder_tasks where id = $1", [t1])), "founders: no direct delete");
  check(denied(await as("fay", "insert into public.founder_task_owners (task_id, member_id) values ($1, $2)", [t1, memberId.nim])), "founders: no direct owner rows (a non-founder can't be slipped in)");
  check(denied(await as("fay", "delete from public.founder_activity")), "founders: the history can't be erased");
  check(denied(await as("fay", "update public.founder_activity set actor_id = $1", [memberId.fox])), "founders: the history can't be rewritten");
  check(denied(await as("fay", "insert into public.founder_task_comments (task_id, author_id, body) values ($1, $2, 'x')", [t1, memberId.fox])), "founders: no direct comments (nobody writes in another's name)");
  check(denied(await as("fay", "delete from public.founders where member_id = $1", [memberId.fox])), "founders: a founder can't remove another founder's mark");

  // ---- comments: everyone talks, only the author deletes --------------------------------------
  const c1 = await as("fay", "select public.founder_add_comment($1, '  דיברתי עם הבניין  ') as id", [t1]);
  check(!c1.error && c1.rows?.[0]?.id, `founders: a founder comments (${c1.error ?? "ok"})`);
  const cid = c1.rows?.[0]?.id;
  const seen = (await as("fox", "select body, author_id from public.founder_task_comments where task_id = $1", [t1])).rows ?? [];
  check(seen.length === 1 && seen[0].body === "דיברתי עם הבניין" && seen[0].author_id === memberId.fay, "founders: the other founder reads it, trimmed, with its author");
  check(Boolean((await as("fay", "select public.founder_add_comment($1, '   ')", [t1])).error), "founders: an empty comment is refused");
  check(Boolean((await as("fox", "select public.founder_delete_comment($1)", [cid])).error), "founders: a founder can't delete someone else's comment");
  check(!(await as("fay", "select public.founder_delete_comment($1)", [cid])).error, "founders: the author deletes their own comment");

  // ---- reads: founders only ------------------------------------------------------------------
  const ownerSees = (await as("fay", "select public.founder_add_comment($1, 'x2') as id", [t1])).rows?.[0]?.id;
  for (const tbl of TABLES) {
    const r = await as("admin", `select * from public.${tbl}`);
    check(!r.error && r.rows.length > 0, `founders: the site owner reads ${tbl} (${r.error ?? r.rows.length + " rows"})`);
  }
  check(denied(await as("admin", "update public.founder_tasks set status = 'done' where id = $1", [t1])), "founders: the site owner can't change a task directly");
  check(denied(await as("admin", "delete from public.founder_task_comments")), "founders: nor delete comments");
  check(Boolean((await as("admin", "select public.founder_delete_comment($1)", [ownerSees])).error), "founders: nor through the RPC");
  await as("fay", "select public.founder_delete_comment($1)", [ownerSees]);
  for (const who of ["ed", "nim", "outsider", "spoofed", "guest"]) {
    for (const tbl of TABLES) {
      const r = await as(who, `select * from public.${tbl}`);
      check(empty(r) || Boolean(r.error), `founders: ${who} reads nothing from ${tbl} (${r.error ? "error" : r.rows.length + " rows"})`);
    }
  }
  const people = await as("fay", "select * from public.founder_people()");
  const names = (people.rows ?? []).map((r) => r.full_name).sort();
  check(!people.error && names.includes("Fay Founder") && names.includes("Fox Founder") && !names.includes("Nim Member"), `founders: founder_people() names the founders and only the people involved (${names.join(", ")})`);
  check(!JSON.stringify(people.rows ?? []).includes("@"), "founders: founder_people() never carries an email");

  // ---- delete: any founder, logged with the name ---------------------------------------------
  const t2 = (await create("fox", "להזמין פיצות", [memberId.fox])).rows?.[0]?.id;
  check(!(await as("fay", "select public.founder_delete_task($1)", [t2])).error, "founders: any founder deletes any task");
  check(empty(await as("fay", "select id from public.founder_tasks where id = $1", [t2])), "founders: the deleted task is gone");
  const del = (await as("fay", "select task_id, task_title, actor_id from public.founder_activity where action = 'deleted' and task_title = 'להזמין פיצות'")).rows ?? [];
  check(del.length === 1 && del[0].task_id === null && del[0].task_title === "להזמין פיצות" && del[0].actor_id === memberId.fay, "founders: the history keeps who deleted what");

  // ---- unmarking: founders only; no access, no ownerships, logged; the last one stays --------
  check(Boolean((await as("admin", "select public.founder_set_founder($1, false)", [memberId.fox])).error), "founders: an admin can't remove a founder");
  check(denied(await as("admin", "delete from public.founders where member_id = $1", [memberId.fox])), "founders: nor delete the mark directly");
  check(!(await as("fay", "select public.founder_set_founder($1, false)", [memberId.fox])).error, "founders: a founder removes a founder");
  check((await isFounder("fox")) === false, "founders: the unmarked founder is no longer a founder");
  for (const tbl of TABLES) {
    const r = await as("fox", `select * from public.${tbl}`);
    check(empty(r), `founders: the unmarked founder reads nothing from ${tbl}`);
  }
  check(Boolean((await as("fox", "select public.founder_set_status($1, 'done')", [t1])).error), "founders: the unmarked founder can't change tasks");
  check(empty(await as("fay", "select 1 from public.founder_task_owners where member_id = $1", [memberId.fox])), "founders: the unmarked founder owns no tasks any more");
  check((await as("fay", "select 1 from public.founder_activity where action = 'founder_removed'")).rows?.length === 1, "founders: the removal is in the history");
  const peopleAfter = (await as("fay", "select full_name, is_founder from public.founder_people()")).rows ?? [];
  check(peopleAfter.some((r) => r.full_name === "Fox Founder" && r.is_founder === false), "founders: a past founder still reads by name in the history");

  // ---- the last founder can't be removed, by anyone, any way ------------------------------------
  const last = await as("fay", "select public.founder_set_founder($1, false)", [memberId.fay]);
  check(Boolean(last.error) && /last founder/.test(last.error), `founders: the last founder can't remove themself (${last.error ?? "allowed!"})`);
  let ownerTry = null;
  try {
    await db.query("delete from public.founders");
  } catch (e) {
    ownerTry = e.message;
  }
  check(/last founder/.test(ownerTry ?? ""), "founders: not even by SQL as the owner");
  check((await isFounder("fay")) === true, "founders: fay is still a founder");

  // ---- an admin a founder adds gets in like any founder -----------------------------------------
  check(!(await as("fay", "select public.founder_set_founder($1, true)", [adminMember])).error, "founders: a founder adds an admin as a founder");
  check((await isFounder("admin")) === true, "founders: a marked admin is a founder");
  check((await as("admin", "select id from public.founder_tasks")).rows?.length === 1, "founders: and now reads the board");
  const selfOut = await as("admin", "select public.founder_set_founder($1, false)", [adminMember]);
  check(!selfOut.error, `founders: a founder can leave while another founder remains (${selfOut.error ?? "ok"})`);
  check((await isFounder("admin")) === false, "founders: the admin is back to an editor");
}
