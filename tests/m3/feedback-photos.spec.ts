import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { MAX_PHOTOS, MAX_PHOTO_BYTES, checkPhotoBytes, isDriveUrl, photoExt, photoPath, photoPathExt } from "../../src/lib/photos/rules";
import { safeNext } from "../../src/lib/auth/next-path";
import { NOTE_MAX, feedbackErrorKey, parseScore } from "../../src/lib/feedback/rules";

// Meeting feedback and meeting photos (DECISIONS 03.12). This setup can't reach Supabase, so everyone is
// a guest here: every page of it must turn guests away, and the rest is checked on the source, the SQL
// text and the pure rules (the database side is in scripts/rls-feedback-photos.mjs).

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
const SQL = "supabase/migrations/20261204120000_feedback_and_photos.sql";
const UUID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

for (const prefix of ["", "/en"]) {
  for (const [path, enc] of [
    ["/photos", "%2Fphotos"], // guard on /photos itself: after login the guest comes back here and is forwarded to the photos tab
    ["/photos?m=zero-to-hero-1", "%2Fphotos%3Fm%3Dzero-to-hero-1"], // the meeting rides along in `next`
    ["/admin/photos", "%2Fadmin%2Fphotos"],
    ["/admin/feedback", "%2Fadmin%2Ffeedback"],
  ] as const) {
    test(`guests are sent to log in from ${prefix}${path}, with nothing of it in the page`, async ({ page }) => {
      const res = await page.goto(`${prefix}${path}`);
      await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=${enc}$`));
      expect(res?.status()).toBeLessThan(500);
      for (const id of ["feedback-card", "feedback-dialog", "photos-chip", "meeting-photo", "feedback-result", "admin-photo", "album-link"]) await expect(page.getByTestId(id)).toHaveCount(0);
    });
  }
}

test("a guest gets no photo from /api/photos/<id>", async ({ request }) => {
  const res = await request.get(`/api/photos/${UUID}`, { maxRedirects: 0 });
  expect(res.status()).toBe(403);
  expect(res.headers()["cache-control"]).toMatch(/no-store/);
  expect((await res.body()).length).toBeLessThan(40);
});

test.describe("source and rules", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("photo rules: 10 per meeting, 8 MB, jpeg/png/webp by name and by bytes, Drive links only", () => {
    expect([MAX_PHOTOS, MAX_PHOTO_BYTES]).toEqual([10, 8 * 1024 * 1024]);
    expect(["a.JPG", "b.jpeg", "c.png", "d.WebP"].map(photoExt)).toEqual(["jpg", "jpg", "png", "webp"]);
    for (const bad of ["a.heic", "b.gif", "c.svg", "d.jpg.exe", "e", "", "f.pdf"]) expect(photoExt(bad), bad).toBeNull();
    expect(photoPathExt("fb-past", photoPath("fb-past", UUID, "png"))).toBe("png");
    for (const bad of [`other/${UUID}.jpg`, `fb-past/${UUID}.gif`, "fb-past/../x.jpg", `fb-past/${UUID}.jpg/x`, "fb-past/not-a-uuid.jpg", `_incoming/${UUID}.jpg`, `fb-past/${UUID}.JPG`])
      expect(photoPathExt("fb-past", bad), bad).toBeNull();
    expect(photoPathExt("../x", `../x/${UUID}.jpg`)).toBeNull();
    // The dot is a real dot, as in the database: another character in its place is refused.
    for (const ext of ["jpg", "png", "webp"]) expect(photoPathExt("fb-past", `fb-past/${UUID}x${ext}`), ext).toBeNull();
    expect(photoPathExt("fb-past", `fb-past/${UUID}-jpg`)).toBeNull();
    const pad = (a: number[]) => Uint8Array.from([...a, ...Array(16).fill(0)]);
    expect(checkPhotoBytes("jpg", pad([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(checkPhotoBytes("png", pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(checkPhotoBytes("webp", Uint8Array.from([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]))).toBe(true);
    expect(checkPhotoBytes("jpg", Uint8Array.from(Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>")))).toBe(false);
    expect(checkPhotoBytes("png", pad([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(checkPhotoBytes("webp", pad([]))).toBe(false);
    expect(checkPhotoBytes("jpg", new Uint8Array(3))).toBe(false);
    expect(isDriveUrl("https://drive.google.com/drive/folders/1AbC_dEf-GhI?usp=sharing")).toBe(true);
    for (const bad of ["http://drive.google.com/x", "https://drive.google.com.evil.test/x", "https://evil.test/drive.google.com/x", "javascript:alert(1)", "https://docs.google.com/x", "https://drive.google.com/", "https://drive.google.com/x y", ""])
      expect(isDriveUrl(bad), bad).toBe(false);
  });

  test("feedback rules: a score 1 to 5, notes up to 2000, the database's error codes map to messages", () => {
    expect(NOTE_MAX).toBe(2000);
    expect(["1", "5", 3].map(parseScore)).toEqual([1, 5, 3]);
    for (const bad of ["0", "6", "2.5", "", "x", null, undefined]) expect(parseScore(bad), String(bad)).toBeNull();
    expect(feedbackErrorKey("feedback_not_open")).toBe("notOpen");
    expect(feedbackErrorKey("note_too_long")).toBe("tooLong");
    expect(feedbackErrorKey("anything else")).toBe("failed");
    expect(feedbackErrorKey(undefined)).toBe("failed");
  });

  test("the migration: feedback is anonymous to founders, photos are members-only and private, nothing is written directly", () => {
    const sql = read(SQL).replace(/--.*$/gm, "");
    // No API role writes any of the three tables directly; reads are RLS-limited.
    expect(sql).toMatch(/revoke all on public\.meeting_feedback, public\.meeting_photos, public\.meeting_albums from public, anon, authenticated;/);
    expect(sql).toMatch(/grant select on public\.meeting_feedback, public\.meeting_photos, public\.meeting_albums to authenticated;/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*meeting_(feedback|photos|albums)/);
    // Feedback: exactly one read policy on the table, and it is "my own row". No admin policy.
    expect((sql.match(/on public\.meeting_feedback for select/g) ?? []).length).toBe(1);
    expect(sql).toMatch(/on public\.meeting_feedback for select to authenticated\s+using \(member_id = \(select public\.current_member_id\(\)\)\)/);
    // The founders' results: admins only, and no member column anywhere in what it returns.
    const results = sql.slice(sql.indexOf("function public.admin_feedback_results"), sql.indexOf("function public.photos_register"));
    expect(results).toMatch(/if not public\.is_admin\(\) then/);
    expect(results).not.toMatch(/member_id|full_name|email|created_at|updated_at/);
    expect(results).toMatch(/order by md5\(f\.id::text\)/);
    // Answers open at the meeting's start, for published meetings.
    expect(sql).toMatch(/e\.status = 'published'/);
    expect(sql).toMatch(/if v_starts > now\(\) then\s+raise exception 'feedback_not_open'/);
    // The bucket: private, 8 MB, images only. Members read only registered files of published meetings.
    expect(sql).toMatch(/values \('meeting-photos', 'meeting-photos', false, 8388608, array\['image\/jpeg', 'image\/png', 'image\/webp'\]\)/);
    expect(sql).toMatch(/on storage\.objects for select to authenticated\s+using \(\s+bucket_id = 'meeting-photos'\s+and \(select public\.is_member\(\)\)\s+and exists \(/);
    expect(sql).toMatch(/where p\.path = storage\.objects\.name and e\.status = 'published'/);
    // The Drive link lives apart from `events` (guests read events).
    expect(sql).toMatch(/create table public\.meeting_albums/);
    expect(sql).not.toMatch(/alter table public\.events/);
    expect(sql).toMatch(/drive_url ~ '\^https:\/\/drive\\\.google\\\.com\//);
    // Every new function pins its search_path.
    const fns = sql.match(/create (or replace )?function public\.\w+/g) ?? [];
    expect(fns.length).toBeGreaterThanOrEqual(9);
    expect((sql.match(/set search_path = ''/g) ?? []).length).toBe(fns.length);
  });

  test("the photos actions: the photos job, a path we issued, the bytes checked, failures cleaned up, Drive never fetched", () => {
    const a = code("src/app/[locale]/admin/photos/actions.ts");
    expect((a.match(/await adminClient\("photos"\)/g) ?? []).length).toBe(5);
    expect(a).not.toMatch(/adminClient\("full"\)|adminClient\(\)/);
    expect(a).toMatch(/createSignedUploadUrl\(path\)/);
    expect(a).toMatch(/photoPathExt\(event\.slug, path\)/);
    expect(a).toMatch(/checkPhotoBytes\(ext, bytes\)/);
    expect(a).toMatch(/rpc\("photos_register"/);
    expect(a).toMatch(/rpc\("photos_remove"/);
    expect(a).toMatch(/rpc\("photos_set_order"/);
    expect(a).toMatch(/rpc\("photos_set_album"/);
    expect(a).not.toMatch(/\.from\("meeting_(photos|albums)"\)\s*\.(insert|update|delete|upsert)/);
    expect(a).not.toMatch(/fetch\(/);
    expect(a).not.toMatch(/service_role|SERVICE_ROLE/);
    // The photos screen's only outside call is the browser's PUT to the signed upload URL.
    expect(code("src/components/admin/photos/photo-uploader.tsx")).not.toMatch(/drive\.google/);
  });

  test("guest → login → photos tab: /photos guards itself, `next` carries the meeting, and stays a same-site path", () => {
    const pp = code("src/app/[locale]/photos/page.tsx");
    // The guard sits on /photos (a #fragment does not survive a login), then it forwards to the tab.
    expect(pp).toMatch(/await requireMember\(slug \? `\/photos\?m=\$\{slug\}` : "\/photos"\)/);
    expect(pp).toMatch(/\[a-z0-9\]\[a-z0-9-\]\*\$\/\.test\(m\)/); // the meeting slug is checked before it goes into `next`
    expect(pp.indexOf("requireMember(")).toBeLessThan(pp.indexOf("redirect({"));
    // Every sign-in route reads `next` through safeNext and puts it back after the locale.
    for (const f of ["src/app/api/auth/callback/route.ts", "src/app/api/auth/otp/route.ts", "src/app/[locale]/login/page.tsx"]) expect(code(f), f).toMatch(/safeNext\(/);
    expect(code("src/lib/auth/finish.ts")).toMatch(/localized\(locale, next\)/);
    // safeNext keeps the photos address with its meeting, and still refuses everything that leaves the site.
    expect(safeNext("/photos?m=zero-to-hero-1", "/me")).toBe("/photos?m=zero-to-hero-1");
    expect(safeNext("/photos", "/me")).toBe("/photos");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example/photos", "javascript:alert(1)", "/photos?m=a b", "/api/auth/signout", "photos", ""]) expect(safeNext(bad, "/me"), bad).toBe("/me");
  });

  test("the members' pages (designer's looks, 03.12): photos A+B, feedback 2; members only; no photo count anywhere", () => {
    // Placement A (03.12): the photos live in מפגשים (a tab) and on every lecture and workshop page; /photos forwards.
    const pp = code("src/components/photos/photos-tab.tsx");
    expect(code("src/app/[locale]/photos/page.tsx")).toMatch(/redirect\(\{ href: slug \? `\/learn#photos-\$\{slug\}` : "\/learn#photos"/);
    const learn = code("src/app/[locale]/learn/page.tsx");
    expect(learn).toMatch(/if \(authOn\) await requireMember\("\/learn"\)/);
    expect(learn).toMatch(/photos=\{supabase \? <PhotosTab meetings=\{meetings\} \/> : undefined\}/); // members area on only
    const lp = code("src/components/photos/lesson-photos.tsx");
    expect(lp).toMatch(/data-testid="lesson-photos"/);
    expect(lp).toMatch(/href=\{`\/learn#photos-\$\{slug\}`\}/);
    expect(lp).toMatch(/rel="noopener noreferrer"/);
    for (const p of ["lectures", "workshops"]) expect(code("src/app/[locale]/" + p + "/[slug]/page.tsx")).toMatch(/<LessonPhotos eventId=\{event\.id\} slug=\{slug\} locale=\{l\} \/>/);
    expect(code("src/lib/photos/meetings.ts")).toMatch(/import "server-only"/);
    expect(code("src/components/members/members-shelf.tsx")).not.toMatch(/photos/i);
    const col = code("src/components/photos/meeting-collage.tsx");
    expect(col).toMatch(/rel="noopener noreferrer"/);
    expect(col).toMatch(/data-testid="collage-info"/); // the number square: meeting number, date, title
    expect(col).toMatch(/data-testid="album-link"/); // the Drive square
    expect(col).toMatch(/STEPS: Record<number, number\[\]>/); // stepped columns
    expect(col).toMatch(/stroke="currentColor"/); // thin diagonal lines
    expect(col).toMatch(/showModal\(\)/); // the open-photo view
    // No photo count: not in the collage, the page, the open-photo view or the texts.
    expect(col).not.toMatch(/\{photos\.length\}|\{index \+ 1\} \/ |\/ \$\{photos\.length/);
    expect(pp).not.toMatch(/\{photos\.length\}|photoCount/);
    expect(lp).not.toMatch(/photos\.length\}|photoCount/);
    for (const lang of ["he", "en"]) {
      const m = JSON.parse(read(`messages/${lang}.json`)).photos;
      for (const k of ["lead", "title", "emptyTitle", "emptyBody", "driveFolder", "meetingNo"]) expect(m[k], `${lang}.${k}`).not.toMatch(/\{count\}|\{total\}|\b10\b|עשר|\bten\b/i);
    }
    const route = code("src/app/api/photos/[id]/route.ts");
    expect(route).toMatch(/createSignedUrl\(photo\.path, 60\)/);
    expect(route).toMatch(/hasAuthCookie/);
    // Entry points (03.12): the photos tab and the lesson pages for members; the management home links the admin screen.
    expect(code("src/components/content/lesson-tabs.tsx")).toMatch(/"photos"/);
    expect(code("src/app/[locale]/admin/home.tsx")).toMatch(/href="\/admin\/photos"/);
    // Feedback (look 1, one form): all three questions together in the card and in the popup; score required.
    const fa = code("src/app/[locale]/feedback/actions.ts");
    expect(fa).toMatch(/viewer\.kind === "member"/);
    expect(fa).toMatch(/rpc\("save_my_feedback"/);
    expect(fa).toMatch(/from\("meeting_feedback"\)\.select\("score, improve_note, keep_note"\)\.eq\("event_id", eventId\)/); // my own row only (RLS)
    expect(fa).not.toMatch(/member_id|admin_feedback_results|full_name|email/);
    const form = code("src/components/feedback/feedback-form.tsx");
    expect(form).toMatch(/disabled=\{score < 1 \|\| busy\}/); // score required
    expect((form.match(/note\("(improve|keep)"/g) ?? []).length).toBe(2); // the two optional notes
    for (const f of ["src/components/feedback/feedback-card.tsx", "src/components/feedback/feedback-dialog.tsx"]) expect(code(f), f).toMatch(/<FeedbackForm/);
    expect(code("src/components/feedback/feedback-card.tsx")).toMatch(/tau_member=1/);
    expect(code("src/components/feedback/feedback-dialog.tsx")).toMatch(/showModal\(\)/);
    expect(code("src/components/feedback/feedback-dialog.tsx")).toMatch(/<AnonPill \/>/);
    const popup = code("src/components/feedback/feedback-popup.tsx");
    expect(popup).toMatch(/tau_member=1/);
    expect(popup).toMatch(/myPendingFeedback\(\)/);
    expect(popup).toMatch(/localStorage\.setItem\(KEY\(e\.id\), "1"\)/); // once per meeting on this device
    expect(popup).toMatch(/whats-new-popup/); // one dialog at a time
    expect(code("src/app/[locale]/layout.tsx")).toMatch(/<FeedbackPopup \/>/);
    expect(code("src/app/[locale]/events/[slug]/page.tsx")).toMatch(/authOn && \(past \|\| live\) && <FeedbackCard eventId=\{event\.id\}/);
  });

  test("the founders' results screen reads only the anonymous function, and needs the feedback job (or full)", () => {
    const p = code("src/app/[locale]/admin/feedback/page.tsx");
    expect(p).toMatch(/requireAdmin\("\/admin\/feedback", "feedback"\)/);
    expect(p).toMatch(/rpc\("admin_feedback_results"\)/);
    expect(p).not.toMatch(/\.from\("meeting_feedback"\)|member_id|full_name/);
  });

  test("the feedback job (DECISIONS 06.12): the results function checks the job, stays anonymous, and nothing else is opened", () => {
    const sql = read("supabase/migrations/20261206120000_feedback_job.sql");
    expect(sql).toMatch(/alter type public\.admin_job add value if not exists 'feedback';/);
    expect(sql).toMatch(/j\.job::text = 'feedback'/);
    const results = sql.slice(sql.indexOf("function public.admin_feedback_results"), sql.indexOf("-- Function privileges"));
    expect(results).toMatch(/perform public\.assert_feedback_job\(\);/);
    expect(results).not.toMatch(/member_id|full_name|email|created_at|updated_at/);
    expect(results).toMatch(/order by md5\(f\.id::text\)/);
    // No policy and no grant: the job reads the answers only through the function.
    expect(sql).not.toMatch(/create policy/);
    expect(sql).not.toMatch(/grant [^;]*meeting_feedback/);
    expect(sql).toMatch(/grant execute on function public\.has_feedback_job\(\), public\.my_admin_access\(\) to authenticated;/);
    expect(sql).not.toMatch(/grant execute on function [^;]*assert_feedback_job/);
  });

  test("the texts: both languages carry the same keys; no raw colours or physical sides in the new files", () => {
    const he = JSON.parse(read("messages/he.json"));
    const en = JSON.parse(read("messages/en.json"));
    for (const ns of ["photos", "feedback"]) expect(Object.keys(he[ns]).sort(), ns).toEqual(Object.keys(en[ns]).sort());
    expect(he.admin.photosTab && he.admin.feedbackTab && en.admin.photosTab && en.admin.feedbackTab).toBeTruthy();
    for (const f of [
      "src/app/[locale]/admin/photos/page.tsx", "src/app/[locale]/admin/feedback/page.tsx", "src/components/photos/photos-tab.tsx", "src/components/photos/lesson-photos.tsx", "src/components/admin/photos/photo-uploader.tsx", "src/components/photos/meeting-collage.tsx",
      "src/components/feedback/feedback-dialog.tsx", "src/components/feedback/feedback-card.tsx",
    ]) {
      const s = code(f);
      expect(s, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(s, f).not.toMatch(/\b(ml|mr|pl|pr|left|right|text-left|text-right)-/);
    }
  });
});
