// "What's new": supabase/migrations/20261203120000_whats_new.sql (DECISIONS 03.12).
// Run by scripts/check-db.mjs last, reusing earlier personas: fay (a founder), admin (the site owner),
// mia (material job), nim (a listed member), outsider, spoofed and guest.
//
// What must hold:
//   * only founders and the site owner write entries (RPCs only; no direct writes for anyone);
//   * members read published 'members' entries only; drafts and 'founders' entries never; founders and
//     the owner read everything; guests, outsiders and a spoofed JWT read nothing;
//   * links are site paths only;
//   * each member reads and moves only their own seen mark, only forward, to now; an edit doesn't make
//     a published entry new again, publishing again does.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  spoofed: { id: "00000000-0000-4000-8000-00000000000f", email: "fay@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
  mia: { id: "00000000-0000-4000-8000-0000000004a1", email: "mia@club.test" },
};

export async function runWhatsNewChecks(db, check) {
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
  const L = (s) => `whats-new: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const none = (r) => Boolean(r.error) || (r.rows ?? []).length === 0;
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const SAVE = "select public.admin_save_update($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as id";
  // he = the Hebrew line; title and button get short defaults unless given in `extra`.
  const save = async (who, id, he, en, link, aud, pub, extra = {}) => {
    const r = await as(who, SAVE, [
      id, extra.title_he ?? "חדש", extra.title_en ?? null, he, en,
      extra.button_he ?? "לנסות", extra.button_en ?? null, link ?? "/me", aud, pub,
    ]);
    return { ...r, id: r.rows?.[0]?.id };
  };
  const ids = (r) => (r.rows ?? []).map((x) => x.id);
  const seenOf = async (who) => (await as(who, "select seen_at from public.member_updates_seen")).rows ?? [];
  const unseen = async (who = "nim") => ids(await as(who, "select * from public.my_unseen_updates()"));

  // ---- writing: founders and the owner only --------------------------------------------------------
  const pub = await save("fay", null, " רשימת לינקדאין ", "The LinkedIn list", "/members/linkedin", "members", true);
  check(ok(pub) && pub.id, L(`a founder publishes an entry (${pub.error ?? "ok"})`));
  const draft = await save("admin", null, "טיוטה", null, null, "members", false);
  check(ok(draft), L(`the site owner saves a draft (${draft.error ?? "ok"})`));
  const fonly = await save("fay", null, "למייסדים בלבד", null, null, "founders", true);
  check(ok(fonly), L("a founder publishes a founders-only entry"));
  check((await db.query("select line_he from public.site_updates where id = $1", [pub.id])).rows[0].line_he === "רשימת לינקדאין", L("the text is trimmed"));
  for (const who of ["mia", "nim", "outsider", "spoofed", "guest"]) {
    check(err(await save(who, null, "x", null, null, "members", true)), L(`${who} can't write an entry`));
    check(err(await save(who, pub.id, "hacked", null, null, "members", true)), L(`${who} can't edit an entry`));
    check(err(await as(who, "select public.admin_delete_update($1)", [pub.id])), L(`${who} can't delete an entry`));
  }
  for (const who of ["fay", "admin", "nim"]) {
    check(denied(await as(who, "insert into public.site_updates (text_he) values ('x')")), L(`${who} can't insert directly`));
    check(denied(await as(who, "update public.site_updates set text_he = 'x'")), L(`${who} can't update directly`));
    check(denied(await as(who, "delete from public.site_updates")), L(`${who} can't delete directly`));
  }
  check(err(await save("fay", null, "  ", "x", null, "members", true)), L("an entry needs a Hebrew line"));
  check(err(await save("fay", null, "x", null, null, "members", true, { title_he: " " })), L("an entry needs a Hebrew title"));
  check(err(await save("fay", null, "x", null, null, "members", true, { button_he: "" })), L("an entry needs a Hebrew button word"));
  check(err(await as("fay", SAVE, [null, "t", null, "x", null, "b", null, null, "members", true])), L("an entry needs a link"));
  check(err(await save("fay", null, "x".repeat(121), null, null, "members", true)), L("a line is at most 120 characters"));
  check(err(await save("fay", null, "x", null, null, "members", true, { title_he: "x".repeat(41) })), L("a title is at most 40 characters"));
  check(err(await save("fay", null, "x", null, null, "members", true, { button_he: "x".repeat(25) })), L("a button word is at most 24 characters"));
  for (const bad of ["https://evil.test", "javascript:alert(1)", "//evil.test", "/a//b", "/x?y=1", "members", " "]) {
    check(err(await save("fay", null, "x", null, bad, "members", true)), L(`a link must be a site path (${bad} refused)`));
  }
  check(err(await save("fay", null, "x", null, null, "everyone", true)), L("an unknown audience is refused"));
  check(err(await save("fay", "00000000-0000-4000-8000-000000000999", "x", null, null, "members", true)), L("editing an unknown entry is refused"));

  // ---- reading ------------------------------------------------------------------------------------------
  const nimSees = ids(await as("nim", "select id from public.site_updates"));
  check(nimSees.includes(pub.id) && !nimSees.includes(draft.id) && !nimSees.includes(fonly.id), L("a member reads published members' entries only (no drafts, no founders-only)"));
  const miaSees = ids(await as("mia", "select id from public.site_updates"));
  check(miaSees.includes(pub.id) && !miaSees.includes(draft.id) && !miaSees.includes(fonly.id), L("an editor reads like a member"));
  for (const who of ["fay", "admin"]) {
    const s = ids(await as(who, "select id from public.site_updates"));
    check(s.includes(pub.id) && s.includes(draft.id) && s.includes(fonly.id), L(`${who} reads every entry, drafts too`));
  }
  for (const who of ["outsider", "spoofed", "guest"]) {
    check(none(await as(who, "select * from public.site_updates")), L(`${who} reads no entries`));
    check(none(await as(who, "select * from public.member_updates_seen")), L(`${who} reads no seen marks`));
    check(err(await as(who, "select public.mark_updates_seen()")), L(`${who} can't set a seen mark`));
    check(err(await as(who, "select * from public.my_unseen_updates()")), L(`${who} can't list unseen updates`));
  }

  // ---- first visit (no mark): only entries published after the member joined the club list -----------
  const old = await save("fay", null, "ישן", null, null, "members", true);
  await db.query("update public.site_updates set published_at = (select min(created_at) from public.members) - interval '1 day' where id = $1", [old.id]);
  const first = await unseen("nim");
  check(first.includes(pub.id) && !first.includes(old.id), L("no mark yet: entries from before the member joined don't show"));
  check(!first.includes(draft.id) && !first.includes(fonly.id), L("unseen never has drafts or founders-only entries for a member"));
  check((await unseen("fay")).includes(fonly.id), L("a founder's unseen list has founders-only entries"));
  const row = (await as("nim", "select * from public.my_unseen_updates()")).rows?.find((r) => r.id === pub.id) ?? {};
  check(Object.keys(row).sort().join() === "button_en,button_he,id,line_en,line_he,link,published_at,title_en,title_he", L("unseen rows carry the tile's fields only"));

  // ---- counts for the admin list --------------------------------------------------------------------------
  const stats = await as("fay", "select * from public.admin_update_stats()");
  const st = (stats.rows ?? []).find((r) => r.update_id === pub.id);
  check(ok(stats) && st && st.seen === 0 && st.total > 0, L(`founders get seen/total counts per entry (${stats.error ?? `${st?.seen}/${st?.total}`})`));
  check(!(stats.rows ?? []).some((r) => r.update_id === draft.id), L("drafts have no counts"));
  check(!JSON.stringify(stats.rows ?? []).includes("@") && Object.keys(st ?? {}).sort().join() === "seen,total,update_id", L("counts only, no names or emails"));
  check(ok(await as("admin", "select * from public.admin_update_stats()")), L("the site owner gets the counts"));
  for (const who of ["mia", "nim", "outsider", "spoofed", "guest"]) {
    check(err(await as(who, "select * from public.admin_update_stats()")), L(`${who} can't get the counts`));
  }

  // ---- the seen mark: own row, forward, to now ----------------------------------------------------------
  check((await seenOf("nim")).length === 0, L("a member with no mark yet has no row (first visit)"));
  check(ok(await as("nim", "select public.mark_updates_seen()")), L("a member marks updates seen"));
  check((await seenOf("nim")).length === 1, L("they read their own mark"));
  check((await as("fay", "select * from public.admin_update_stats()")).rows.find((r) => r.update_id === pub.id).seen === 1, L("the counts go up when a member has seen it"));
  check(!(await unseen("nim")).includes(pub.id), L("after marking, the popup has nothing old"));
  check(ok(await as("fay", "select public.mark_updates_seen()")), L("another member marks theirs"));
  check((await seenOf("nim")).length === 1 && (await as("admin", "select * from public.member_updates_seen")).rows?.length === 0, L("each one reads only their own mark (the site owner too)"));
  for (const who of ["nim", "fay"]) {
    check(denied(await as(who, "update public.member_updates_seen set seen_at = now() + interval '1 year'")), L(`${who} can't move a mark directly`));
    check(denied(await as(who, "insert into public.member_updates_seen (member_id, seen_at) values (public.current_member_id(), now())")), L(`${who} can't insert a mark directly`));
    check(denied(await as(who, "delete from public.member_updates_seen")), L(`${who} can't delete a mark directly`));
  }
  const nimId = (await db.query("select member_id from public.member_emails where email = $1", [P.nim.email])).rows[0].member_id;
  await db.query("update public.member_updates_seen set seen_at = now() + interval '1 day' where member_id = $1", [nimId]);
  await as("nim", "select public.mark_updates_seen()");
  const fwd = (await db.query("select seen_at > now() as later from public.member_updates_seen where member_id = $1", [nimId])).rows[0].later;
  check(fwd === true, L("a mark only moves forward"));
  await db.query("update public.member_updates_seen set seen_at = now() - interval '1 hour' where member_id = $1", [nimId]);

  // ---- unseen: an edit doesn't make it new; publishing again does -----------------------------------
  await db.query("update public.site_updates set published_at = now() - interval '2 hours' where id = $1", [pub.id]);
  check(!(await unseen()).includes(pub.id), L("an entry published before the mark is seen"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין (עודכן)", null, "/members/linkedin", "members", true)), L("a founder edits a published entry"));
  check(!(await unseen()).includes(pub.id), L("the edit doesn't make it new again"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין", null, "/members/linkedin", "members", false)), L("a founder un-publishes it"));
  check(!ids(await as("nim", "select id from public.site_updates")).includes(pub.id), L("members no longer read it"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין", null, "/members/linkedin", "members", true)), L("and publishes it again"));
  check((await unseen()).includes(pub.id), L("now it's new again"));
  check(ok(await as("admin", "select public.admin_delete_update($1)", [draft.id])), L("the site owner deletes an entry"));
  check(!ids(await as("fay", "select id from public.site_updates")).includes(draft.id), L("it's gone"));
}
