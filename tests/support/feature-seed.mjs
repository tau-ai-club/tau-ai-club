// Seed for the feature tests: fake people, fake data, on top of supabase/seed.sql (the real season).
// Everything here is made up (example.test addresses); founder-style names are invented.

export const PERSONAS = {
  member: { name: "מוני חבר", email: "member@example.test", role: "member" },
  member2: { name: "דנה לוי", email: "member2@example.test", role: "member" },
  founder: { name: "פלג מייסד", email: "founder@example.test", role: "member" },
  founder2: { name: "פנינה מייסדת", email: "founder2@example.test", role: "member" },
  owner: { name: "אורי בעלים", email: "owner@example.test", role: "admin" },
  pair: { name: "נועה פייר", email: "pair@example.test", role: "admin" },
  material: { name: "מיכל חומר", email: "material@example.test", role: "admin" },
  editor: { name: "אילן עורך", email: "editor@example.test", role: "admin" },
  feedbackjob: { name: "גל משוב", email: "feedbackjob@example.test", role: "member" },
  editor2: { name: "אסנת עורכת", email: "editor2@example.test", role: "admin" },
};
/** An address that signs in but is not on the club list. */
export const OUTSIDER = { email: "outsider@example.test" };

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
export const PNG1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const LESSON = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>שיעור לדוגמה</title></head><body style="font-family:Arial;background:#0B0A1F;color:#fff;padding:20px"><h1>מה זה פרומפט?</h1><button id="ok" onclick="document.getElementById('m').textContent='נכון!'">להסביר את ההקשר</button><p id="m"></p></body></html>`;

export async function seed(db) {
  const ids = {}, authId = {};
  let n = 1;
  const as = async (key, fn) => {
    await db.query("begin");
    try {
      await db.exec("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: authId[key], email: PERSONAS[key].email, role: "authenticated", aud: "authenticated" })]);
      const out = await fn();
      await db.query("commit");
      return out;
    } catch (e) { await db.query("rollback"); throw e; }
  };
  const addPerson = async (key, p) => {
    const aid = `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`;
    authId[key] = aid;
    await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [aid, p.email]);
    const r = await db.query(
      "with m as (insert into public.members (full_name, role) values ($1, $2) returning id) insert into public.member_emails (email, member_id, is_primary) select $3, id, true from m returning member_id",
      [p.name, p.role, p.email],
    );
    ids[key] = r.rows[0].member_id;
  };
  for (const [k, p] of Object.entries(PERSONAS)) await addPerson(k, p);
  authId.outsider = `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`;
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [authId.outsider, OUTSIDER.email]);
  await db.query("insert into public.founders (member_id) values ($1), ($2)", [ids.founder, ids.founder2]);
  await db.query("insert into public.site_owners (member_id) values ($1)", [ids.owner]);
  await db.query("insert into public.admin_jobs (member_id, job) values ($1, 'pair'), ($2, 'material'), ($3, 'feedback'), ($4, 'attendance')", [ids.pair, ids.material, ids.feedbackjob, ids.founder2]);
  // DECISIONS 13.12: only ONE person edits attendance (uploads, Luma links): here the second founder holds the 'attendance' job.
  // The other founder and the owner only look.

  // profiles for the viewer and a second member (the directory, the profile page, /me)
  const bio = { member: "בונה פרויקטים עם AI, אוהב קפה ודאטה.", member2: "מפתחת פרונטאנד שלומדת לבנות סוכנים." };
  for (const k of ["member", "member2"]) {
    await db.query("insert into public.profiles (member_id, year, faculty, program, bio_he, links, welcomed_at) values ($1, 2, 'מדעי המחשב', 'תואר ראשון', $2, $3::jsonb, now())", [
      ids[k], bio[k], JSON.stringify({ linkedin: `https://www.linkedin.com/in/fake-${k}` }),
    ]);
  }
  for (const k of ["founder", "owner", "pair", "material", "editor"]) await db.query("insert into public.profiles (member_id, welcomed_at) values ($1, now()) on conflict do nothing", [ids[k]]);

  // fake directory members with LinkedIn links of different ages
  const people = [[0, "יעל אור"], [1, "דור כרמי"], [6, "ענת שחר"], [13, "רועי לוי-אדם"], [14, "מירב צור"], [29, "תומר בלום"], [null, "אביב ללא תאריך"]];
  const fakeIds = [];
  for (let i = 0; i < people.length; i++) {
    const [age, name] = people[i];
    const r = await db.query("with m as (insert into public.members (full_name) values ($1) returning id), e as (insert into public.member_emails (email, member_id, is_primary) select $2, id, true from m) select id from m", [name, `guest${i}@example.test`]);
    const id = r.rows[0].id; fakeIds.push(id);
    await db.query("insert into public.profiles (member_id, year, faculty, program, bio_he, links) values ($1, $2, 'הנדסה', 'תואר שני', $3, $4::jsonb)", [id, 1 + (i % 3), `חבר/ה בדוי/ה מספר ${i}`, JSON.stringify({ linkedin: `https://www.linkedin.com/in/fake-${i}` })]);
    if (age === null) await db.query("delete from public.member_linkedin_dates where member_id = $1", [id]);
    else await db.query("update public.member_linkedin_dates set added_on = ((now() at time zone 'Asia/Jerusalem')::date - $2::int) where member_id = $1", [id, age]);
  }

  // events: the season is supabase/seed.sql; one extra draft event, and the lesson/workshop used by most tests
  const cohort = (await db.query("select id from public.cohorts limit 1")).rows[0].id;
  await db.query("insert into public.events (slug, cohort_id, title_he, title_en, starts_at, ends_at, status) values ('draft-demo', $1, 'אירוע טיוטה', 'Draft demo', now() + interval '60 days', now() + interval '60 days 2 hours', 'draft')", [cohort]);
  const ev = (await db.query("select id from public.events where slug = 'zero-to-hero-2'")).rows[0].id;
  const pastEv = (await db.query("select id from public.events where slug = 'zero-to-hero-1'")).rows[0].id;

  // The site runs on http://127.0.0.1 here, the real one on https: photo links are checked to start with https.
  await db.query("alter table public.profiles drop constraint if exists profiles_photo_url_check");
  // attendance: the viewer came to the first workshop (a Luma import, as an admin does it); the fakes registered for the second
  for (const id of fakeIds) await db.query("insert into public.attendance (event_id, member_id, status) values ($1, $2, 'registered')", [ev, id]);

  await as("founder2", async () => db.query("select public.admin_import_attendance($1, $2::jsonb, true)", [pastEv, JSON.stringify([{ email: PERSONAS.member.email, going: true, checked_in: true }, { email: PERSONAS.member2.email, going: true, checked_in: false }])]));
  // files: a PDF and an interactive lesson on the second workshop (objects live in the shim's in-memory storage)
  const storage = new Map();
  const pdfPath = "zero-to-hero-2/sample-summary.pdf", lessonPath = "zero-to-hero-2/prompt-lesson.html";
  storage.set(`event-files/${pdfPath}`, { body: PDF, type: "application/pdf" });
  storage.set(`event-files/${lessonPath}`, { body: Buffer.from(LESSON), type: "text/plain; charset=utf-8" });
  const pdf = (await db.query("insert into public.event_files (event_id, path, title_he, title_en, status) values ($1, $2, 'סיכום הסדנה (PDF)', 'Workshop summary', 'published') returning id", [ev, pdfPath])).rows[0].id;
  const lesson = (await db.query("insert into public.event_files (event_id, path, title_he, title_en, status) values ($1, $2, 'מה זה פרומפט?', 'What is a prompt?', 'published') returning id", [ev, lessonPath])).rows[0].id;

  // founders' board
  const t1 = (await db.query("insert into public.founder_tasks (title, status, created_by) values ('להכין מצגת לפתיחה', 'doing', $1) returning id", [ids.founder])).rows[0].id;
  const t2 = (await db.query("insert into public.founder_tasks (title, status, created_by) values ('לתאם צילום קבוצתי', 'todo', $1) returning id", [ids.founder2])).rows[0].id;
  await db.query("insert into public.founder_task_owners (task_id, member_id) values ($1, $2), ($3, $4)", [t1, ids.founder, t2, ids.founder2]);


  // ---- things made through the real functions, as the people who would make them ----
  const propose = (key, kind, cat, title, summary, spots) => as(key, async () => (await db.query("select public.propose_initiative('he', $1, $2, $3, $4, 'יום חמישי, 18:00', 'בקמפוס', $5, null) as id", [kind, cat, title, summary, spots])).rows[0].id);
  const review = (id, decision, club, note) => as("founder", async () => db.query("select public.admin_review_initiative($1, $2, $3, $4, null, 'he')", [id, decision, club, note]));
  // a club initiative (a founder's goes up at once), a member's that was approved, one waiting, one sent back with a note
  const clubInit = await propose("founder", "club", "hackathon", "האקתון AI של המועדון", "יום של בנייה בצוותים, עם אוכל ומנטורים.", 30);
  const memberInit = await propose("member2", "member", "study_group", "קבוצת לימוד: Deep Learning", "נעבור יחד על הקורס, פרק בשבוע.", 5);
  await review(memberInit, "publish", false, null);
  const waitingInit = await propose("member", "member", "project", "ערב בניית פרויקטי גמר", "ערב עבודה משותף עם קפה.", 12);
  const returnedInit = await propose("member", "member", "other", "מפגש קפה וקוד", "נפגשים לעבוד יחד.", null);
  await review(returnedInit, "return", false, "נשמע מעולה! חסר לנו מתי ואיפה, תוסיפו ונאשר.");
  // the same two again, for the phone run (the tests change what they touch)
  await propose("member", "member", "volunteering", "סיור במעבדת רובוטיקה", "מבקרים במעבדה באוניברסיטה.", 10);
  const returnedInit2 = await propose("member", "member", "other", "הרצאות בזק של חברים", "חמש דקות כל אחד.", null);
  await review(returnedInit2, "return", false, "רעיון טוב! חסר לנו מתי ואיפה, תוסיפו ונאשר.");

  // pAIr: a published round on the second workshop, with the viewer and a second member as a pair
  await as("founder", async () => {
    const rid = (await db.query("select public.admin_pair_open_round($1) as id", [ev])).rows[0].id;
    await db.query("select public.admin_pair_set_people($1, $2::uuid[])", [rid, `{${ids.member},${ids.member2},${fakeIds[0]},${fakeIds[1]}}`]);
    await db.query("select public.admin_pair_save_groups($1, $2::jsonb)", [rid, JSON.stringify([[ids.member, ids.member2], [fakeIds[0], fakeIds[1]]])]);
    await db.query("select public.admin_pair_publish($1, true)", [rid]);
  });

  // what's new: one published entry; everyone has already seen it except the editor persona (who has the pop-up and the purple border)
  await as("founder", async () => db.query("select public.admin_save_update(null, 'סרגל חדש', 'New bar', 'עכשיו אפשר לראות את התמונות מהמפגשים', 'Meeting photos are now here', 'לתמונות', 'To the photos', '/learn', 'members', true)"));
  for (const k of Object.keys(PERSONAS)) if (k !== "editor" && k !== "editor2") await db.query("insert into public.member_updates_seen (member_id, seen_at) values ($1, now() + interval '1 minute')", [ids[k]]);

  // feedback on the 2 Dec meeting from three people (the admin results page needs a few answers to show notes)
  const fbEvent = (await db.query("select id from public.events where slug = 'entrepreneurship-tech-or-maccabi'")).rows[0].id;
  for (const [k, score] of [["member2", 5], ["founder2", 4], ["pair", 5]]) await as(k, async () => db.query("select public.save_my_feedback($1, $2, 'עוד זמן לשאלות', 'ההרצאה המעשית')", [fbEvent, score]));

  // a meeting photo on the opening night, registered the way the admin page does it
  const openEv = (await db.query("select id from public.events where slug = 'cohort-02-opening'")).rows[0].id;
  const photoPath = `cohort-02-opening/${"0123abcd-0000-4000-8000-000000000001"}.png`;
  storage.set(`meeting-photos/${photoPath}`, { body: PNG1, type: "image/png" });
  await db.query("insert into storage.buckets (id, name) values ('meeting-photos', 'meeting-photos') on conflict do nothing");
  await db.query("insert into storage.objects (bucket_id, name) values ('meeting-photos', $1) on conflict do nothing", [photoPath]);
  await as("founder", async () => db.query("select public.photos_register($1, $2)", [openEv, photoPath]));

  // toolbox: one item by a member (visible to everyone)
  const toolSlug = await as("member2", async () => (await db.query("select public.tool_add('skill', 'סקיל לדוגמה: סיכום מאמרים', 'מסכם מאמר ארוך לחמש נקודות ברורות, וחוסך זמן קריאה.', array['studying','research'], 'beginner', 'לפני: מאמר של 20 עמודים. אחרי: חמש נקודות.', 'npx example-skill install', 'https://github.com/example/summarize-skill') as slug")).rows[0].slug);

  // A project by member2, with member as a co-builder (the shared area, DECISIONS 06.12).
  const projectSlug = await as("member2", async () => (await db.query("select public.project_add($1, $2, $3, $4::text[], $5, $6, null, $7::uuid[]) as slug", ["מתכנן מבחנים", "בונה לוח לימודים מתאריכי המבחנים ומשימות הקורס", "אתר קטן שמקבל את תאריכי המבחנים ובונה לוח לימוד שבועי.", ["Claude Code", "Supabase"], "https://studyplan.example.test", "https://github.com/example/studyplan", [ids.member]])).rows[0].slug);
  return { initiatives: { clubInit, memberInit, waitingInit, returnedInit }, toolSlug, projectSlug, personas: PERSONAS, ids, authId, cohort, event: ev, pastEvent: pastEv, fakeIds, files: { pdf, lesson }, tasks: [t1, t2], storage };
}
