import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { BUTTON_MAX, LINE_MAX, TITLE_MAX, UPDATE_PAGES, iconFor, isSitePath } from "../../src/lib/whats-new/rules";

// "What's new" (DECISIONS 03.12): popup C, the /whats-new archive and /admin/whats-new. This setup
// can't reach Supabase, so everyone is a guest here: the member and admin pages must turn guests
// away, and the rest is checked on the source and the pure rules (the database side is in
// scripts/rls-whats-new.mjs).

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

for (const prefix of ["", "/en"]) {
  for (const [path, enc] of [["/whats-new", "%2Fwhats-new"], ["/admin/whats-new", "%2Fadmin%2Fwhats-new"]] as const) {
    test(`guests are sent to log in from ${prefix}${path}, with nothing of it in the page`, async ({ page }) => {
      const res = await page.goto(`${prefix}${path}`);
      await expect(page).toHaveURL(new RegExp(`${prefix}/login\\?next=${enc}$`));
      expect(res?.status()).toBeLessThan(500);
      await expect(page.getByTestId("update-tile")).toHaveCount(0);
      await expect(page.getByTestId("whats-new-popup")).toHaveCount(0);
    });
  }
}

test.describe("source and rules", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("the rules: lengths, links are paths of this site, the icon follows the link", () => {
    expect([TITLE_MAX, LINE_MAX, BUTTON_MAX]).toEqual([40, 120, 24]);
    expect(isSitePath("/members/linkedin")).toBe(true);
    for (const bad of ["https://evil.example", "//evil.example", "javascript:alert(1)", "members", "/a b", "/x?y=1", ""]) expect(isSitePath(bad)).toBe(false);
    for (const p of UPDATE_PAGES) expect(isSitePath(p.path)).toBe(true);
    expect(iconFor("/members/linkedin")).toBe("linkedin");
    expect(iconFor("/learn")).toBe("play");
    expect(iconFor("/initiatives")).toBe("people");
    expect(iconFor("/me")).toBe("sparkle");
  });

  test("the popup: member hint only, once per page load, any close marks seen, never on the archive or log-in", () => {
    const pop = code("src/components/whats-new/whats-new-popup.tsx");
    expect(pop).toMatch(/tau_member=1/);
    expect(pop).toMatch(/if \(!member \|\| skip \|\| asked\.current\) return;/);
    expect(pop).toMatch(/pathname\.startsWith\("\/whats-new"\) \|\| pathname\.startsWith\("\/login"\)/);
    expect(pop).toMatch(/onClose=\{done\}/);
    expect(pop).toMatch(/markUpdatesSeen\(\)/);
    expect(pop).toMatch(/showModal\(\)/);
    expect(pop).toMatch(/href="\/whats-new"/);
    // The layout mounts it; the first-visit welcome is not part of this (not approved).
    expect(code("src/app/[locale]/layout.tsx")).toMatch(/<WhatsNewPopup \/>/);
    expect(pop).not.toMatch(/welcome/i);
  });

  test("the server actions: members only, through the database functions", () => {
    const a = code("src/components/whats-new/whats-new-actions.ts");
    expect(a).toMatch(/^"use server";/);
    expect(a.match(/viewer\.kind !== "member"/g)?.length).toBe(2);
    expect(a).toMatch(/rpc\("my_unseen_updates"\)/);
    expect(a).toMatch(/rpc\("mark_updates_seen"\)/);
  });

  test("the archive: members only, unseen from the database, opening it marks seen after render", () => {
    const page = code("src/app/[locale]/whats-new/page.tsx");
    expect(page).toMatch(/requireMember\("\/whats-new"\)/);
    expect(page).toMatch(/rpc\("my_unseen_updates"\)/);
    expect(page).toMatch(/quiet=\{!fresh\.has\(u\.id\)\}/);
    expect(page).toMatch(/<MarkUpdatesSeen \/>/);
    expect(code("src/lib/supabase/config.ts")).toMatch(/"\/whats-new"/);
  });

  test("admin: founders and the owner only (area full), saved by the database function, linked in the menu", () => {
    expect(code("src/app/[locale]/admin/whats-new/page.tsx")).toMatch(/requireAdmin\("\/admin\/whats-new", "full"\)/);
    const act = code("src/app/[locale]/admin/whats-new/actions.ts");
    expect(act.match(/adminClient\("full"\)/g)?.length).toBe(2);
    expect(act).toMatch(/rpc\("admin_save_update"/);
    expect(act).toMatch(/rpc\("admin_delete_update"/);
    expect(act).toMatch(/!isSitePath\(v\.link\)/);
    expect(code("src/app/[locale]/admin/menu.ts")).toMatch(/href: "\/admin\/whats-new", key: "whatsNewTab", area: "full"/);
    // Seen counts are numbers only, from the database.
    expect(code("src/app/[locale]/admin/whats-new/page.tsx")).toMatch(/rpc\("admin_update_stats"\)/);
  });

  test("the texts: both languages carry the same keys, and no raw colours or physical sides in the new files", () => {
    const he = JSON.parse(read("messages/he.json")).whatsNew;
    const en = JSON.parse(read("messages/en.json")).whatsNew;
    expect(Object.keys(he).sort()).toEqual(Object.keys(en).sort());
    expect(he.eyebrow).toBe("מאז הביקור הקודם");
    for (const f of [
      "src/components/whats-new/whats-new-popup.tsx",
      "src/components/whats-new/update-tile.tsx",
      "src/components/admin/whats-new/update-form.tsx",
      "src/app/[locale]/whats-new/page.tsx",
      "src/app/[locale]/admin/whats-new/page.tsx",
    ]) {
      const s = code(f);
      expect(s, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(s, f).not.toMatch(/\b(ml|mr|pl|pr|left|right)-[\w[]|text-(left|right)/);
    }
  });
});
