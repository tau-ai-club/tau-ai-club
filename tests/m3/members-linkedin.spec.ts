import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { linkedinUrl } from "../../src/lib/members/linkedin-url";
import { NEW_DAYS, daysSince, isNewLink, israelDay } from "../../src/lib/members/linkedin-new";

// "Connect on LinkedIn" (25.11), one view with /members since 03.12 (mock ② "המדף שלי"): the members
// with a LinkedIn link, for signed-in members only; /members/linkedin forwards to /members. This setup can't reach Supabase, so everyone is a guest here: guests
// are sent to log in and never get the list. The rest is checked on the source and the helper.

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

for (const prefix of ["", "/en"]) {
  test(`guests are sent to log in from the old ${prefix}/members/linkedin link, which now returns to /members, with no list in the page`, async ({ page }) => {
    const res = await page.goto(`${prefix}/members/linkedin`);
    await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=%2Fmembers$`));
    expect(res?.status()).toBeLessThan(500);
    await expect(page.getByTestId("members-directory")).toHaveCount(0);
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
    const page = code("src/app/[locale]/members/page.tsx");
    expect(page).toMatch(/await requireMember\("\/members"\)/);
    expect(page).toMatch(/robots: \{ index: false/);
    expect(page).not.toMatch(/service|SERVICE_ROLE|email|phone/);
    const lib = code("src/lib/members/linkedin.ts");
    expect(lib).toMatch(/import "server-only"/);
    expect(lib).toMatch(/getMemberDirectory\(supabase\)/); // active members, members only
    expect(lib).toMatch(/\.from\("profiles"\)\.select\("member_id, linkedin:links->>linkedin"\)/); // the linkedin key only
    expect(lib).toMatch(/\.from\("profiles"\)\.select\("member_id, bio_he, bio_en, linkedin:links->>linkedin"\)/); // the members page adds the bio members already see
    expect(lib).not.toMatch(/member_contacts|member_emails|email|phone|github|website/);
    expect(lib).toMatch(/m\.id !== viewerId/); // not yourself
  });

  test("the marks stay in the viewer's browser: nothing is sent or stored on the server", () => {
    const list = code("src/components/members/members-grid.tsx");
    const marks = code("src/components/members/linkedin-marks.ts");
    // Done marks and "not now" (03.12) live in this browser only, keyed by the viewer's member id.
    expect(marks).toMatch(/window\.localStorage\.getItem\(key\)/);
    expect(marks).toMatch(/`tau-linkedin-\$\{kind\}:\$\{viewerId\}`/);
    expect(marks).toMatch(/type Kind = "done" \| "later"/);
    for (const [f, s] of [["shelf", list], ["meter", code("src/components/members/squares-meter.tsx")], ["marks", marks], ["card", code("src/components/members/linkedin-new-card.tsx")]]) {
      expect(s, f).not.toMatch(/fetch\(|"use server"|supabase|action=/);
    }
    expect(list).toMatch(/useLinkedinMarks\(viewerId\)/);
    expect(list).toMatch(/target="_blank"\s+rel="noopener noreferrer nofollow"/);
    expect(list).toMatch(/<SquaresMeter n=\{n\} total=\{total\}/); // the squares meter replaces the old map (03.12, mock ②)
  });

  test("the way in sits inside the members area, next to the directory, not in the top nav", () => {
    // The old address forwards (what's-new entries and bookmarks keep working); it is no longer a view of its own.
    const old = code("src/app/[locale]/members/linkedin/page.tsx");
    expect(old).toMatch(/await requireMember\("\/members"\)/);
    expect(old).toMatch(/redirect\(\{ href: "\/members", locale \}\)/);
    expect(read("src/components/site/member-nav.tsx")).not.toMatch(/members\/linkedin/);
    expect(read("src/components/site/linkedin-nav-badge.tsx")).not.toMatch(/href=/); // a count inside Members, not a link of its own
    const he = JSON.parse(read("messages/he.json")).directory;
    const en = JSON.parse(read("messages/en.json")).directory;
    expect(he.viewAll).toBe("חברים");
    expect(he.linkedinOpen).toBe("פתיחה");
    for (const k of ["viewsLabel", "viewAll", "linkedinOpen", "linkedinOpenSr", "linkedinMark", "linkedinLocalNote"]) {
      expect(he[k], k).toBeTruthy();
      expect(en[k], k).toBeTruthy();
    }
  });

  test("new = added or changed in the last 14 Israel days, today included (DECISIONS 03.12)", () => {
    expect(NEW_DAYS).toBe(14);
    const today = "2026-12-03";
    expect(isNewLink("2026-12-03", today)).toBe(true); // today
    expect(isNewLink("2026-12-02", today)).toBe(true);
    expect(isNewLink("2026-11-20", today)).toBe(true); // 13 days ago
    expect(isNewLink("2026-11-19", today)).toBe(false); // 14 days ago: old, as member_linkedin_new_count()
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
    expect(code("src/components/site/member-nav.tsx")).toMatch(/\{member && <LinkedinNavBadge variant="dot" \/>\}/);
    expect(code("src/components/shared/shared-tabs.tsx")).toMatch(/t\.key === "members" && member && <LinkedinNavBadge \/>/);
  });

  test("the marker hides what this viewer marked or put off; the card is on /me only when someone is new", () => {
    const marks = code("src/components/members/linkedin-marks.ts");
    expect(marks).toMatch(/export const stillNew = \(ids: readonly string\[\], m: \{ done: string\[\]; later: string\[\] \}\) => ids\.filter\(\(id\) => !m\.done\.includes\(id\) && !m\.later\.includes\(id\)\)/);
    const card = code("src/components/members/linkedin-new-card.tsx");
    expect(card).toMatch(/if \(shown\.length === 0\) return null;/);
    expect(card).toMatch(/onClick=\{\(\) => marks\.notNow\(shown\.map\(\(p\) => p\.id\)\)\}/);
    expect(card).toMatch(/href="\/members"/);
    expect(code("src/components/site/linkedin-nav-badge.tsx")).toMatch(/stillNew\(news\.ids, marks\)/);
    const me = code("src/app/[locale]/me/page.tsx");
    expect(me).toMatch(/\{liNew\.length > 0 && \(\s*<LinkedinNewCard/);
    expect(me).toMatch(/getLinkedinMembers\(supabase, viewer\.member\.id\)/);
    // No "next" button (03.12): the list has no sticky "mark and open the next one" bar.
    expect(code("src/components/members/members-grid.tsx")).not.toMatch(/sticky|openNext|linkedinNext/);
  });

  test("one members view (13.12): the squares meter, a switch between two square-card grids, each person once, a Profile button on every connected card, people without a link last", () => {
    const grid = code("src/components/members/members-grid.tsx");
    expect(grid).toMatch(/data-testid="members-grid"/);
    expect(grid).toMatch(/role="tablist"/);
    expect(grid).toMatch(/tabBtn\("todo", t\("gridNotConnected"\), todo\.length\)/);
    expect(grid).toMatch(/tabBtn\("done", t\("gridConnected"\), n\)/);
    // Square cards, 3 per row from a tablet up, 2 on a phone.
    expect(grid).toMatch(/aspect-square/);
    expect(grid).toMatch(/grid-cols-2 gap-3 sm:grid-cols-3/);
    // Each person once: "not connected" is everyone with a link who is not marked; "connected" is the marked ones.
    expect(grid).toMatch(/const todo = withLink\.filter\(\(r\) => !isDone\(r\.id\)\)/);
    // People without a LinkedIn link come after everyone who can be marked.
    expect(grid.indexOf("todo.map(todoCard)")).toBeGreaterThan(-1);
    expect(grid.indexOf("noLink.map(noLinkCard)")).toBeGreaterThan(grid.indexOf("todo.map(todoCard)"));
    expect(grid).toMatch(/data-testid="shelf-profile"/);
    expect(grid).toMatch(/href=\{`\/members\/\$\{r\.id\}`\}/);
    // No picture switch left from the 13.12 mock.
    expect(code("src/app/[locale]/members/page.tsx")).not.toMatch(/searchParams|layout=|card=/);
    // Motion library + Phosphor, reduced motion respected.
    expect(grid).toMatch(/from "@phosphor-icons\/react"/);
    expect(grid).toMatch(/from "motion"/);
    expect(grid).toMatch(/prefers-reduced-motion: reduce/);
    expect(code("src/components/members/squares-meter.tsx")).toMatch(/prefers-reduced-motion: reduce/);
    const he = JSON.parse(read("messages/he.json"));
    const en = JSON.parse(read("messages/en.json"));
    for (const k of ["linkedinAdded", "linkedinNoneNew", "linkedinNewTag", "linkedinNewChip", "linkedinNewMenu", "meterLabel", "meterCaption", "meterFull", "tabsLabel", "tabGo", "tabMine", "gridNotConnected", "gridConnected", "gridMarked", "gridUnmarked", "sectionNew", "sectionTodo", "sectionNoLink", "noneLeft", "shelfCallout", "mineEmpty", "profile", "unmarkSr", "shelfMarked", "shelfUnmarked"]) {
      expect(he.directory[k], k).toBeTruthy();
      expect(en.directory[k], k).toBeTruthy();
    }
    for (const k of ["linkedinCardTag", "linkedinCardTitle", "linkedinCardBody", "linkedinCardMore", "linkedinCardConnect", "linkedinCardLater", "linkedinCardNote"]) {
      expect(he.me[k], k).toBeTruthy();
      expect(en.me[k], k).toBeTruthy();
    }
    expect(he.directory.tabGo).toBe("להתחבר");
    expect(he.directory.tabMine).toBe("החברים שלי");
    expect(he.directory.profile).toBe("פרופיל");
    expect(he.me.linkedinCardLater).toBe("לא עכשיו");
  });

});
