// "Connect on LinkedIn" new vs old: supabase/migrations/20261202180000_linkedin_dates.sql (DECISIONS 02.12).
// Run by scripts/check-db.mjs last, reusing earlier personas: nim (a listed member), fay (a founder),
// admin (the site owner), outsider, spoofed and guest.
//
// What must hold:
//   * a link already there has no date (old); adding one, or changing it to a different address,
//     records today (Israel time); the same address written differently keeps its date; no link, no row;
//   * the date can't be set or read directly by anyone; the list reads only member id + day, only for
//     active members with a link, and only members can call it.

const P = {
  admin: { id: "00000000-0000-4000-8000-00000000000a", email: "admin@club.test" },
  outsider: { id: "00000000-0000-4000-8000-00000000000d", email: "outsider@gmail.test" },
  spoofed: { id: "00000000-0000-4000-8000-00000000000f", email: "fay@club.test" },
  fay: { id: "00000000-0000-4000-8000-0000000002f1", email: "fay@club.test" },
  nim: { id: "00000000-0000-4000-8000-0000000002f3", email: "nim@club.test" },
};

export async function runLinkedinDateChecks(db, check) {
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
  const L = (s) => `linkedin-dates: ${s}`;
  const ok = (r) => !r.error;
  const err = (r) => Boolean(r.error);
  const denied = (r) => Boolean(r.error) || r.affected === 0;
  const memberOf = async (email) => (await db.query("select member_id from public.member_emails where email = $1", [email])).rows[0]?.member_id;
  const nim = await memberOf(P.nim.email);
  const fay = await memberOf(P.fay.email);
  const today = (await db.query("select (now() at time zone 'Asia/Jerusalem')::date::text as d")).rows[0].d;
  const dateOf = async (id) => (await db.query("select added_on::text as d from public.member_linkedin_dates where member_id = $1", [id])).rows[0]?.d ?? null;
  const setLink = (who, url) =>
    as(who, "update public.profiles set links = case when $1::text is null then links - 'linkedin' else links || jsonb_build_object('linkedin', $1::text) end where member_id = public.current_member_id()", [url]);

  // A link already there before this migration: simulated as the table owner (no trigger skipped:
  // the row is written, then its date is removed, which is what an existing link looks like).
  await db.query("insert into public.profiles (member_id) values ($1) on conflict do nothing", [nim]);
  await db.query("insert into public.profiles (member_id) values ($1) on conflict do nothing", [fay]);
  await db.query("update public.profiles set links = links || '{\"linkedin\": \"https://www.linkedin.com/in/fay-old\"}' where member_id = $1", [fay]);
  await db.query("delete from public.member_linkedin_dates where member_id = $1", [fay]);
  const before = await as("nim", "select * from public.member_linkedin_dates()");
  check(ok(before) && !before.rows.some((r) => r.member_id === fay), L("a link that was already there has no date (old)"));

  // Adding, re-saving, changing, removing.
  check(ok(await setLink("nim", "https://www.linkedin.com/in/nim-member")), L("a member adds their LinkedIn"));
  check((await dateOf(nim)) === today, L("it's dated today (Israel time)"));
  await db.query("update public.member_linkedin_dates set added_on = '2026-01-01' where member_id = $1", [nim]);
  check(ok(await setLink("nim", "https://il.linkedin.com/in/NIM-member/")), L("the same address written differently..."));
  check((await dateOf(nim)) === "2026-01-01", L("...keeps its date"));
  check(ok(await as("nim", "update public.profiles set bio_en = 'hi' where member_id = public.current_member_id()")), L("editing another field..."));
  check((await dateOf(nim)) === "2026-01-01", L("...keeps the date"));
  check(ok(await as("nim", "update public.profiles set links = links || '{\"github\": \"https://github.com/nim\"}' where member_id = public.current_member_id()")), L("adding another kind of link..."));
  check((await dateOf(nim)) === "2026-01-01", L("...keeps the date"));
  check(ok(await setLink("nim", "https://www.linkedin.com/in/nim-new")), L("changing to a different address..."));
  check((await dateOf(nim)) === today, L("...is new again"));
  check(ok(await setLink("nim", null)), L("removing the link..."));
  check((await dateOf(nim)) === null, L("...removes the date"));
  check(ok(await setLink("nim", "https://www.linkedin.com/in/nim-member")), L("adding it back"));
  check((await dateOf(nim)) === today, L("is new"));
  check(ok(await as("nim", "select public.save_my_profile('Nim Member', null, null, null, null, null, '{\"linkedin\": \"https://www.linkedin.com/in/nim-member\"}'::jsonb, null, null, false, false)")), L("saving the profile form with the same link..."));
  check((await dateOf(nim)) === today, L("...keeps the date (the form path runs the same trigger)"));

  // Reading: members only, id + day only, active members with a link only.
  const list = await as("fay", "select * from public.member_linkedin_dates()");
  const row = (list.rows ?? []).find((r) => r.member_id === nim);
  check(ok(list) && row && Object.keys(row).sort().join() === "added_on,member_id", L("a member reads member id + day, nothing else"));
  for (const who of ["outsider", "spoofed", "guest"]) {
    check(err(await as(who, "select * from public.member_linkedin_dates()")), L(`${who} can't read the dates`));
  }
  // The "new" count: last 14 days (today included; 20261203180000), not the caller, members only, a number only.
  const count = async (who) => (await as(who, "select public.member_linkedin_new_count() as n")).rows?.[0]?.n;
  const c0 = await count("fay");
  check(Number.isInteger(c0) && c0 >= 1, L(`a member gets the count of new links (${c0})`));
  check((await count("nim")) === c0 - 1, L("the caller's own link isn't counted for them"));
  await db.query("update public.member_linkedin_dates set added_on = (now() at time zone 'Asia/Jerusalem')::date - 13 where member_id = $1", [nim]);
  check((await count("fay")) === c0, L("13 days ago still counts as new"));
  await db.query("update public.member_linkedin_dates set added_on = (now() at time zone 'Asia/Jerusalem')::date - 14 where member_id = $1", [nim]);
  check((await count("fay")) === c0 - 1, L("14 days ago is old"));
  for (const who of ["outsider", "spoofed", "guest"]) check(err(await as(who, "select public.member_linkedin_new_count()")), L(`${who} can't get the count`));

  // (member_status has only 'active' today; member_linkedin_dates() also filters on it for later.)

  // Nobody reads or writes the table directly.
  for (const who of ["nim", "fay", "admin", "outsider", "guest"]) {
    check(err(await as(who, "select * from public.member_linkedin_dates")), L(`${who} can't read the table directly`));
    check(denied(await as(who, "insert into public.member_linkedin_dates (member_id, added_on) values ($1, current_date)", [fay])), L(`${who} can't add a date directly`));
    check(denied(await as(who, "update public.member_linkedin_dates set added_on = current_date")), L(`${who} can't change a date directly`));
  }
  check(err(await as("nim", "update public.profiles set created_at = now() where member_id = public.current_member_id()")), L("(profiles' own columns stay closed as before)"));
}
