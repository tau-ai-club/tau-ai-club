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
  const SAVE = "select public.admin_save_update($1, $2, $3, $4, $5, $6) as id";
  const save = async (who, id, he, en, link, aud, pub) => {
    const r = await as(who, SAVE, [id, he, en, link, aud, pub]);
    return { ...r, id: r.rows?.[0]?.id };
  };
  const ids = (r) => (r.rows ?? []).map((x) => x.id);
  const seenOf = async (who) => (await as(who, "select seen_at from public.member_updates_seen")).rows ?? [];

  // ---- writing: founders and the owner only --------------------------------------------------------
  const pub = await save("fay", null, " רשימת לינקדאין ", "The LinkedIn list", "/members/linkedin", "members", true);
  check(ok(pub) && pub.id, L(`a founder publishes an entry (${pub.error ?? "ok"})`));
  const draft = await save("admin", null, "טיוטה", null, null, "members", false);
  check(ok(draft), L(`the site owner saves a draft (${draft.error ?? "ok"})`));
  const fonly = await save("fay", null, "למייסדים בלבד", null, null, "founders", true);
  check(ok(fonly), L("a founder publishes a founders-only entry"));
  check((await db.query("select text_he from public.site_updates where id = $1", [pub.id])).rows[0].text_he === "רשימת לינקדאין", L("the text is trimmed"));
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
  check(err(await save("fay", null, "x".repeat(121), null, null, "members", true)), L("a line is at most 120 characters"));
  for (const bad of ["https://evil.test", "javascript:alert(1)", "//evil.test", "/a//b", "/x?y=1", "members"]) {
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
  }

  // ---- the seen mark: own row, forward, to now ----------------------------------------------------------
  check((await seenOf("nim")).length === 0, L("a member with no mark yet has no row (first visit)"));
  check(ok(await as("nim", "select public.mark_updates_seen()")), L("a member marks updates seen"));
  check((await seenOf("nim")).length === 1, L("they read their own mark"));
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
  const unseen = async () =>
    ids(await as("nim", "select u.id from public.site_updates u where u.published_at > coalesce((select s.seen_at from public.member_updates_seen s), '-infinity')"));
  check(!(await unseen()).includes(pub.id), L("an entry published before the mark is seen"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין (עודכן)", null, "/members/linkedin", "members", true)), L("a founder edits a published entry"));
  check(!(await unseen()).includes(pub.id), L("the edit doesn't make it new again"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין", null, null, "members", false)), L("a founder un-publishes it"));
  check(!ids(await as("nim", "select id from public.site_updates")).includes(pub.id), L("members no longer read it"));
  check(ok(await save("fay", pub.id, "רשימת לינקדאין", null, null, "members", true)), L("and publishes it again"));
  check((await unseen()).includes(pub.id), L("now it's new again"));
  check(ok(await as("admin", "select public.admin_delete_update($1)", [draft.id])), L("the site owner deletes an entry"));
  check(!ids(await as("fay", "select id from public.site_updates")).includes(draft.id), L("it's gone"));
}
