import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { linkedinUrl } from "../../src/lib/members/linkedin-url";
import { NEW_DAYS, daysSince, isNewLink, israelDay } from "../../src/lib/members/linkedin-new";

// "Connect on LinkedIn" (25.11): /members/linkedin lists the members with a LinkedIn link, for
// signed-in members only. This setup can't reach Supabase, so everyone is a guest here: guests
// are sent to log in and never get the list. The rest is checked on the source and the helper.

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

for (const prefix of ["", "/en"]) {
  test(`guests are sent to log in from ${prefix}/members/linkedin, with no list in the page`, async ({ page }) => {
    const res = await page.goto(`${prefix}/members/linkedin`);
    await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=%2Fmembers%2Flinkedin$`));
    expect(res?.status()).toBeLessThan(500);
    await expect(page.getByTestId("members-linkedin")).toHaveCount(0);
    await expect(page.getByTestId("linkedin-row")).toHaveCount(0);
  });
}

test.describe("source and helper", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("only a real LinkedIn address opens from the list", () => {
    expect(linkedinUrl("https://www.linkedin.com/in/someone/")).toBe("https://www.linkedin.com/in/someone/");
    expect(linkedinUrl("http://il.linkedin.com/in/someone")).toBe("https://il.linkedin.com/in/someone");
    expect(linkedinUrl("https://linkedin.com/in/x")).toBe("https://linkedin.com/in/x");
    for (const bad of ["javascript:alert(1)", "https://evil.example/linkedin.com", "https://linkedin.com.evil.example/in/x", "https://notlinkedin.com/in/x", "", null, 42, "x".repeat(400)]) {
      expect(linkedinUrl(bad), String(bad)).toBeNull();
    }
  });

  test("members only, and only what member pages already show: name, photo, year, faculty, the LinkedIn link", () => {
    const page = code("src/app/[locale]/members/linkedin/page.tsx");
    expect(page).toMatch(/await requireMember\("\/members\/linkedin"\)/);
    expect(page).toMatch(/robots: \{ index: false/);
    expect(page).not.toMatch(/service|SERVICE_ROLE|email|phone/);
    const lib = code("src/lib/members/linkedin.ts");
    expect(lib).toMatch(/import "server-only"/);
    expect(lib).toMatch(/getMemberDirectory\(supabase\)/); // active members, members only
    expect(lib).toMatch(/\.from\("profiles"\)\.select\("member_id, linkedin:links->>linkedin"\)/); // the linkedin key only
    expect(lib).not.toMatch(/member_contacts|member_emails|email|phone|github|website/);
    expect(lib).toMatch(/m\.id !== viewerId/); // not yourself
  });

  test("the marks stay in the viewer's browser: nothing is sent or stored on the server", () => {
    const list = code("src/components/members/linkedin-list.tsx");
    const marks = code("src/components/members/linkedin-marks.ts");
    // Done marks and "not now" (03.12) live in this browser only, keyed by the viewer's member id.
    expect(marks).toMatch(/window\.localStorage\.getItem\(key\)/);
    expect(marks).toMatch(/`tau-linkedin-\$\{kind\}:\$\{viewerId\}`/);
    expect(marks).toMatch(/type Kind = "done" \| "later"/);
    for (const [f, s] of [["list", list], ["marks", marks], ["card", code("src/components/members/linkedin-new-card.tsx")], ["chip", code("src/components/members/linkedin-new-chip.tsx")]]) {
      expect(s, f).not.toMatch(/fetch\(|"use server"|supabase|action=/);
    }
    expect(list).toMatch(/useLinkedinMarks\(viewerId\)/);
    expect(list).toMatch(/target="_blank"\s+rel="noopener noreferrer nofollow"/);
    expect(list).toMatch(/data-testid="linkedin-legend"/); // the map's counts replace the progress bar (03.12, layout C)
  });

  test("the way in sits inside the members area, next to the directory, not in the top nav", () => {
    expect(code("src/app/[locale]/members/page.tsx")).toMatch(/<MembersViews current="all" viewerId=\{viewer\.member\.id\} newIds=\{newIds\} \/>/);
    expect(code("src/app/[locale]/members/linkedin/page.tsx")).toMatch(/<MembersViews current="linkedin" viewerId=\{viewer\.member\.id\} newIds=/);
    expect(code("src/components/members/members-views.tsx")).toMatch(/href: "\/members\/linkedin"/);
    expect(read("src/components/site/member-nav.tsx")).not.toMatch(/members\/linkedin/);
    expect(read("src/components/site/linkedin-nav-badge.tsx")).not.toMatch(/href=/); // a count inside Members, not a link of its own
    const he = JSON.parse(read("messages/he.json")).directory;
    const en = JSON.parse(read("messages/en.json")).directory;
    expect(he.viewLinkedin).toBe("להתחבר בלינקדאין");
    expect(he.linkedinOpen).toBe("פתיחה");
    for (const k of ["viewsLabel", "viewAll", "viewLinkedin", "linkedinTitle", "linkedinBody", "linkedinOpen", "linkedinOpenSr", "linkedinMark", "linkedinDone", "linkedinEmpty", "linkedinLocalNote", "linkedinOpenSr"]) {
      expect(he[k], k).toBeTruthy();
      expect(en[k], k).toBeTruthy();
    }
  });

  test("new = added or changed in the last 30 Israel days, today included (DECISIONS 03.12)", () => {
    expect(NEW_DAYS).toBe(30);
    const today = "2026-12-03";
    expect(isNewLink("2026-12-03", today)).toBe(true); // today
    expect(isNewLink("2026-12-02", today)).toBe(true);
    expect(isNewLink("2026-11-04", today)).toBe(true); // 29 days ago
    expect(isNewLink("2026-11-03", today)).toBe(false); // 30 days ago: old, as member_linkedin_new_count()
    expect(isNewLink("2026-12-04", today)).toBe(false); // a future day is not trusted
    for (const bad of [null, undefined, "", "yesterday", "2026-12-03T00:00:00Z"]) expect(isNewLink(bad, today), String(bad)).toBe(false);
    expect(daysSince("2026-11-30", "2026-12-03")).toBe(3);
    expect(daysSince("2026-03-26", "2026-03-28")).toBe(2); // across the clock change
    expect(israelDay(new Date("2026-12-02T22:30:00Z"))).toBe("2026-12-03"); // after midnight in Israel
  });

  test("the dates: members-only RPC, ids and days only; the marker gets ids, never names or links", () => {
    const lib = code("src/lib/members/linkedin.ts");
    expect(lib).toMatch(/supabase\.rpc\("member_linkedin_dates"\)/);
    expect(lib).toMatch(/export async function getLinkedinNewIds\(supabase: SupabaseClient, viewerId: string, today: string\): Promise<string\[\]>/);
    expect(lib).toMatch(/id !== viewerId && isNewLink\(day, today\)/);
    const action = code("src/components/site/linkedin-news-action.ts");
    expect(action).toMatch(/^"use server";/);
    expect(action).toMatch(/if \(viewer\.kind !== "member"\) return null;/);
    expect(action).toMatch(/return \{ viewerId: viewer\.member\.id, ids: await getLinkedinNewIds\(/);
    expect(action).not.toMatch(/full_name|linkedin:|photo|email|phone/);
    // The badge asks only with the member hint (inside MemberSectionLinks), like the admin link.
    expect(code("src/components/site/member-nav.tsx")).toMatch(/data-testid="nav-members">\s*\{members\}\s*(\{\}\s*)?<LinkedinNavBadge \/>/);
  });

  test("the marker hides what this viewer marked or put off; the card is on /me only when someone is new", () => {
    const marks = code("src/components/members/linkedin-marks.ts");
    expect(marks).toMatch(/export const stillNew = \(ids: readonly string\[\], m: \{ done: string\[\]; later: string\[\] \}\) => ids\.filter\(\(id\) => !m\.done\.includes\(id\) && !m\.later\.includes\(id\)\)/);
    const card = code("src/components/members/linkedin-new-card.tsx");
    expect(card).toMatch(/if \(shown\.length === 0\) return null;/);
    expect(card).toMatch(/onClick=\{\(\) => marks\.notNow\(shown\.map\(\(p\) => p\.id\)\)\}/);
    expect(card).toMatch(/href="\/members\/linkedin"/);
    expect(code("src/components/site/linkedin-nav-badge.tsx")).toMatch(/stillNew\(news\.ids, marks\)/);
    const me = code("src/app/[locale]/me/page.tsx");
    expect(me).toMatch(/\{liNew\.length > 0 && \(\s*<LinkedinNewCard/);
    expect(me).toMatch(/getLinkedinMembers\(supabase, viewer\.member\.id\)/);
    // No "next" button (03.12): the list has no sticky "mark and open the next one" bar.
    expect(code("src/components/members/linkedin-list.tsx")).not.toMatch(/sticky|openNext|linkedinNext/);
  });

  test("layout C: a square per member on top, the last 30 days first, a dashed line, then the older ones", () => {
    const list = code("src/components/members/linkedin-list.tsx");
    expect(list).toMatch(/data-testid="linkedin-map"/);
    expect(list).toMatch(/href=\{`#li-\$\{r\.id\}`\}/); // a square jumps to the person's row
    expect(list).toMatch(/id=\{`li-\$\{m\.id\}`\}/);
    expect(list).toMatch(/const RANK: Record<SquareState, number> = \{ new: 0, done: 1, todo: 2 \}/);
    expect(list).toMatch(/data-testid="linkedin-new"/);
    expect(list).toMatch(/data-testid="linkedin-cutoff"/);
    expect(list).toMatch(/data-testid="linkedin-none-new"/);
    expect(list).not.toMatch(/<details/); // nothing folded in C
    const he = JSON.parse(read("messages/he.json"));
    const en = JSON.parse(read("messages/en.json"));
    for (const k of ["linkedinAdded", "linkedinNewTitle", "linkedinNoneNew", "linkedinOldTitle", "linkedinMapTitle", "linkedinMapHint", "linkedinMapNew", "linkedinMapDone", "linkedinMapTodo", "linkedinNewTag", "linkedinCutoff", "linkedinNewChip", "linkedinNewMenu"]) {
      expect(he.directory[k], k).toBeTruthy();
      expect(en.directory[k], k).toBeTruthy();
    }
    for (const k of ["linkedinCardTag", "linkedinCardTitle", "linkedinCardBody", "linkedinCardMore", "linkedinCardConnect", "linkedinCardLater", "linkedinCardNote"]) {
      expect(he.me[k], k).toBeTruthy();
      expect(en.me[k], k).toBeTruthy();
    }
    expect(he.directory.linkedinCutoff).toBe("עד כאן: 30 הימים האחרונים · מכאן ומטה, לפני כן");
    expect(he.me.linkedinCardLater).toBe("לא עכשיו");
  });
});
