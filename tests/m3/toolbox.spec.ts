import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { guideSteps, isImageName, isNewTool, isSafeUrl, parseGithubRepo, readMinutes, readToolFields, toolImageUrl, TOOL_TOPICS } from "../../src/lib/toolbox/types";

// The Toolbox (DECISIONS 04.12). This setup can't reach Supabase, so everyone is a guest here: the public
// pages must work for a guest (the list says "not available" with no data), every member and admin page
// must turn guests away, and the rest is checked on the pure rules, the source and the SQL text (the
// database side is in scripts/rls-toolbox.mjs; the browser flows were run against a mock).

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
// Comments out, but never the "//" inside a string: only whole-line comments and block comments.
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const SQL = "supabase/migrations/20261205120000_toolbox.sql";

for (const prefix of ["", "/en"]) {
  test(`${prefix}/toolbox is public: a guest gets the page and the Shared area item in the header`, async ({ page }) => {
    const res = await page.goto(`${prefix}/toolbox`);
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId("toolbox-page")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(prefix ? "What do you need help with?" : "במה צריך עזרה?");
    await expect(page.locator('header [data-testid="nav-shared"]:visible').first()).toContainText(prefix ? "Shared area" : "אזור שיתופי");
    await expect(page.getByTestId("shared-tab-toolbox")).toHaveAttribute("aria-current", "page");
    // The guest can start adding: the button leads to log-in, which comes back to the form.
    await page.getByTestId("toolbox-add").click();
    await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=%2Ftoolbox%2Fnew$`));
  });
  for (const [path, enc] of [
    ["/toolbox/new", "%2Ftoolbox%2Fnew"],
    ["/toolbox/tool-abcdef1234/edit", "%2Ftoolbox%2Ftool-abcdef1234%2Fedit"],
    ["/admin/toolbox", "%2Fadmin%2Ftoolbox"],
  ] as const) {
    test(`guests are sent to log in from ${prefix}${path}`, async ({ page }) => {
      await page.goto(`${prefix}${path}`);
      await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=${enc}$`));
      for (const id of ["tool-submit", "admin-toolbox", "tool-title"]) await expect(page.getByTestId(id)).toHaveCount(0);
    });
  }
}

test("an unknown item is a 404, and a bad slug never reaches the database", async ({ request }) => {
  for (const slug of ["tool-doesnotexist", "x", "UPPER", "a%20b", "..%2Fadmin"]) {
    const res = await request.get(`/toolbox/${slug}`, { maxRedirects: 0 });
    expect([404, 307, 308]).toContain(res.status());
  }
});

test("/api/toolbox/me answers a guest with empty lists and no caching", async ({ request }) => {
  const res = await request.get("/api/toolbox/me");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toMatch(/no-store/);
  expect(await res.json()).toEqual({ signedIn: false, saved: [], voted: [], mine: [] });
});

test.describe("pure rules", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("parseGithubRepo takes only a repo's front page on github.com", () => {
    expect(parseGithubRepo("https://github.com/anthropics/claude-code")).toBe("anthropics/claude-code");
    expect(parseGithubRepo("  https://github.com/anthropics/claude-code/  ")).toBe("anthropics/claude-code");
    expect(parseGithubRepo("https://github.com/anthropics/claude-code.git")).toBe("anthropics/claude-code");
    for (const bad of [
      "http://github.com/a/b", // not https
      "https://github.com.evil.example/a/b",
      "https://evilgithub.com/a/b",
      "https://github.com@evil.example/a/b",
      "https://user:pw@github.com/a/b",
      "https://github.com:8443/a/b",
      "https://api.github.com/repos/a/b",
      "https://github.com/a",
      "https://github.com/a/b/tree/main",
      "https://github.com/a/b?x=1",
      "https://github.com/a/b#readme",
      "https://github.com/../b",
      "https://github.com/a/..",
      "https://github.com/.hidden/b",
      "https://github.com/a/b c",
      "https://github.com//b",
      "javascript:alert(1)",
      "//github.com/a/b",
      "",
    ]) expect(parseGithubRepo(bad), bad).toBeNull();
  });

  test("isSafeUrl: http(s) only, no spaces, quotes or angle brackets", () => {
    expect(isSafeUrl("https://example.com/a?b=1#c")).toBe(true);
    expect(isSafeUrl("http://example.com")).toBe(true);
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "ftp://x.y/z", "//x.y", "https://x.y/a b", 'https://x.y/"', "https://x.y/<a>", "https://x.y/'", "https://" + "a".repeat(300)]) expect(isSafeUrl(bad), bad).toBe(false);
  });

  const form = (o: Record<string, string | string[]>) => {
    const fd = new FormData();
    const base: Record<string, string | string[]> = { kind: "skill", title: "My tool", why: "It does something useful.", topics: ["writing"], level: "beginner", install: "cmd", source: "", example: "", ...o };
    for (const [k, v] of Object.entries(base)) for (const x of Array.isArray(v) ? v : [v]) fd.append(k, x);
    return fd;
  };
  test("readToolFields checks the form the way the table does", () => {
    const ok = readToolFields(form({}));
    expect(typeof ok).toBe("object");
    expect(ok).toMatchObject({ p_kind: "skill", p_title: "My tool", p_topics: ["writing"], p_level: "beginner", p_install: "cmd", p_source_url: null, p_example: null });
    const err = (o: Record<string, string | string[]>) => readToolFields(form(o));
    expect(err({ kind: "app" })).toBe("errorKind");
    expect(err({ title: "x" })).toBe("errorTitle");
    expect(err({ title: "x".repeat(81) })).toBe("errorTitle");
    expect(err({ why: "short" })).toBe("errorWhy");
    expect(err({ topics: [] })).toBe("errorTopics");
    expect(err({ topics: ["writing", "research", "other", "automation"] })).toBe("errorTopics");
    expect(err({ topics: ["crypto"] })).toBe("errorTopics");
    expect(err({ level: "guru" })).toBe("errorLevel");
    expect(err({ example: "x".repeat(601) })).toBe("errorLong");
    expect(err({ install: "x".repeat(501) })).toBe("errorLong");
    expect(err({ source: "javascript:alert(1)" })).toBe("errorLink");
    expect(err({ install: "", source: "" })).toBe("errorNeedSource");
    expect(typeof err({ kind: "lesson", install: "", source: "" })).toBe("object");
    expect(typeof err({ topics: ["writing", "writing"] })).toBe("object"); // duplicates collapse
    expect(TOOL_TOPICS).toHaveLength(8);
    // The before / after: two different screenshots, or two short texts, or none; never a guide's.
    const A = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.png";
    const B = "1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.webp";
    expect(err({ ba_mode: "images", before_path: A, after_path: B })).toMatchObject({ p_before_path: A, p_after_path: B, p_before_text: null, p_after_text: null });
    expect(err({ ba_mode: "images", before_path: A, after_path: A })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "images", before_path: A, after_path: "" })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "images", before_path: "../x.png", after_path: B })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "images", before_path: "folder/" + A, after_path: B })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "text", before_text: "three clicks", after_text: "one" })).toMatchObject({ p_before_text: "three clicks", p_after_text: "one", p_before_path: null });
    expect(err({ ba_mode: "text", before_text: "only before", after_text: "" })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "text", before_text: "x".repeat(301), after_text: "y" })).toBe("errorBeforeAfter");
    expect(err({ ba_mode: "none", before_text: "ignored", after_text: "ignored" })).toMatchObject({ p_before_text: null, p_after_text: null });
    expect(err({ kind: "lesson", install: "", ba_mode: "images", before_path: A, after_path: B })).toMatchObject({ p_before_path: null, p_after_path: null });
  });

  test("image names, public URLs and guide steps", () => {
    const A = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.png";
    expect(isImageName(A)).toBe(true);
    for (const bad of ["x.png", "../" + A, A + ".svg", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d.gif", "folder/" + A, ""]) expect(isImageName(bad), bad).toBe(false);
    expect(toolImageUrl("../x")).toBe("");
    expect(toolImageUrl(null)).toBe("");
    expect(guideSteps("One.\n\nTwo.\n  \nThree.")).toEqual(["One.", "Two.", "Three."]);
    expect(guideSteps(null)).toEqual([]);
    expect(guideSteps(Array.from({ length: 12 }, (_, i) => "p" + i).join("\n\n"))).toHaveLength(8);
    expect(readMinutes("word ".repeat(400))).toBe(3);
    expect(readMinutes("")).toBe(1);
  });

  test("an item is new for 14 days", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(isNewTool("2026-12-01T12:00:00Z", now)).toBe(true);
    expect(isNewTool("2026-11-20T12:00:00Z", now)).toBe(false);
  });
});

test("the GitHub fetch can only go to api.github.com, with a timeout, no redirects and a size cap", () => {
  const src = code("src/lib/toolbox/github.ts");
  expect(src).toMatch(/^import "server-only";/m);
  // The request URL is built from the two parts parseGithubRepo checked, on a fixed host.
  expect(src).toMatch(/`https:\/\/api\.github\.com\/repos\/\$\{encodeURIComponent\(owner\)\}\/\$\{encodeURIComponent\(name\)\}`/);
  expect(src).toMatch(/parseGithubRepo\(url\)/);
  expect(src).toMatch(/redirect: "manual"/);
  expect(src).toMatch(/\^https:\\\/\\\/api\\\.github\\\.com\\\/repositories\\\/\\d\{1,15\}\$/);
  expect(src).toMatch(/AbortSignal\.timeout\(TIMEOUT_MS\)/);
  expect(src).toMatch(/TIMEOUT_MS = 5000/);
  expect(src).toMatch(/MAX_BYTES/);
  expect(src).toMatch(/x-ratelimit-remaining/);
  expect(src).toMatch(/429/);
  // The only fetch in the file is that one (plus the manual redirect hop); no token, no other host.
  expect((src.match(/\bfetch\(/g) ?? []).length).toBe(1);
  expect(src).not.toMatch(/process\.env|Authorization|Bearer/i);
  // The link in the card is built here, never taken from the response.
  expect(src).toMatch(/url: `https:\/\/github\.com\/\$\{full\}`/);
});

test("the actions check membership, take the GitHub numbers from the server and never from the form", () => {
  const src = code("src/app/[locale]/toolbox/actions.ts");
  expect(src).toMatch(/viewer\.kind !== "member"/);
  expect((src.match(/await memberClient\(\)/g) ?? []).length).toBeGreaterThanOrEqual(7);
  expect(src).toMatch(/fetchGithubRepo\(source\)/);
  expect(src).not.toMatch(/fd\.get\("(stars|gh_|license)/);
  expect(src).toMatch(/mayAsk\(/);
  // The lookup limit counts the save paths too (githubFields), and the link is set to the canonical repo address.
  expect(src).toMatch(/async function githubFields[\s\S]*?mayAsk\(memberKey\)[\s\S]*?fetchGithubRepo\(source\)/);
  expect(src).toMatch(/source: res\.info\.url/);
  // Images: signed upload for a name the database issued; the real bytes are checked afterwards.
  expect(src).toMatch(/rpc\("tool_upload_start"/);
  expect(src).toMatch(/createSignedUploadUrl\(path\)/);
  expect(src).toMatch(/checkPhotoBytes\(ext,/);
  expect(src).toMatch(/revalidatePath\("\/\[locale\]\/toolbox\/\[slug\]", "page"\)/);
  const admin = code("src/app/[locale]/admin/toolbox/actions.ts");
  expect((admin.match(/adminClient\("tools"\)/g) ?? []).length).toBe(2);
});

test("members' text is never rendered as HTML, and links are http(s) with rel", () => {
  for (const file of ["tool-card", "tool-actions", "tool-form", "tool-home", "my-tools", "copy-button", "before-after", "image-slot"]) {
    expect(read(`src/components/toolbox/${file}.tsx`), file).not.toMatch(/dangerouslySetInnerHTML/);
  }
  expect(read("src/app/[locale]/admin/toolbox/page.tsx")).not.toMatch(/dangerouslySetInnerHTML/);
  const page = read("src/app/[locale]/toolbox/[slug]/page.tsx");
  expect(page).not.toMatch(/dangerouslySetInnerHTML/);
  expect(page).toMatch(/rel="ugc nofollow noopener noreferrer"/);
  // The real host is printed, never the raw link text.
  expect(page).toMatch(/new URL\(safeSource\)\.hostname/);
  expect(page).toMatch(/\^https\?:\\\/\\\/\[\^\\s<>"'\]\+\$/);
});

test("the migration: public reads without added_by, RPC-only writes, the tools job, limits", () => {
  const sql = read(SQL);
  expect(sql).toMatch(/alter type public\.admin_job add value if not exists 'tools';/);
  expect(sql).toMatch(/revoke all on public\.tools, public\.tool_saves, public\.tool_votes, public\.tool_reports, public\.tool_uploads from public, anon, authenticated;/);
  // anon's column grant never names added_by; no insert / update / delete grant anywhere.
  const anonGrant = sql.match(/grant select \(([^)]*)\)\s+on public\.tools to anon;/);
  expect(anonGrant?.[1]).toBeTruthy();
  expect(anonGrant?.[1]).not.toMatch(/added_by\b(?!_name)/);
  expect(sql).not.toMatch(/grant\s+(insert|update|delete|all)[^;]*public\.tool/i);
  for (const t of ["tools", "tool_saves", "tool_votes", "tool_reports"]) expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security;`));
  // Every function is security definer with an empty search path (the two small helpers are plain SQL).
  const fns = [...sql.matchAll(/create (?:or replace )?function public\.(\w+)[\s\S]*?\n\$\$;/g)];
  expect(fns.length).toBeGreaterThanOrEqual(13);
  for (const m of fns) {
    if (m[1] === "tool_clean") continue;
    expect(m[0], m[1]).toMatch(/set search_path = ''/);
    expect(m[0], m[1]).toMatch(/security definer/);
  }
  expect(sql).toMatch(/source_url ~ '\^https\?:\/\/\[\^\[:space:\]<>"''\]\+\$'/);
  expect(sql).toMatch(/>= 8 then\s+raise exception 'too many tools today'/);
  expect(sql).toMatch(/>= 20 then\s+raise exception 'too many reports today'/);
  expect(sql).toMatch(/revoke all on function[\s\S]*?public\.tool_display_name\(uuid\), public\.tool_clean\(text\)/);
  // M1 (orphans), M2 (numbers tied to the link), the images.
  expect(sql).toMatch(/not coalesce\(v_owner = v_me and p_status = 'hidden', false\)/);
  expect(sql).toMatch(/check \(gh_repo is null or \(source_url is not null[\s\S]*?'https:\/\/github\.com\/' \|\| lower\(gh_repo\)/);
  expect(sql).toMatch(/gh_stars between 0 and 10000000/);
  expect(sql).toMatch(/gh_repo !~ '\(\^\|\/\)\\\.'/);
  expect(sql).toMatch(/least\(p_gh_pushed_at, now\(\)\)/);
  expect(sql).toMatch(/values \('tool-images', 'tool-images', true, 5242880, array\['image\/jpeg', 'image\/png', 'image\/webp'\]\)/);
  for (const p of ["a member uploads the tool image name they were issued", "a member or the tools job deletes tool images"]) expect(sql).toContain(p);
  expect(sql).toMatch(/with check \(bucket_id = 'tool-images' and \(select public\.tool_upload_mine\(name\)\)\)/);
  expect(sql).toMatch(/>= 8 then\s+raise exception 'too many uploads today'/);
  expect(sql).not.toMatch(/on storage\.objects for (insert|update) to anon/);
  // The helpers are not handed to members.
  const grants = sql.slice(sql.lastIndexOf("grant execute on function"));
  expect(grants).not.toMatch(/tool_display_name|tool_clean|tool_image_ok/);
});

test("the nav item is public and the admin menu has the tools part", () => {
  // The header has the Shared area tab for everyone; the Toolbox is its public sub-tab (members-only ones are marked open: false).
  expect(read("src/components/site/member-nav.tsx")).toMatch(/href="\/shared"/);
  expect(read("src/components/shared/shared-tabs.tsx")).toMatch(/key: "toolbox", href: "\/toolbox", open: true/);
  expect(read("src/app/[locale]/admin/menu.ts")).toMatch(/href: "\/admin\/toolbox", key: "toolsTab", area: "tools"/);
});
