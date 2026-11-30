import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contentEditPath } from "../../src/lib/content/admin-edit";

// Whoever edits lecture material gets a way from a lecture or workshop page to its content editor;
// nobody else does (24.11; who that is: DECISIONS 30.11, the material job, founders, the site owner).

const ID = "11111111-2222-4333-8444-555555555555";
const ROOT = resolve(__dirname, "../..");

test.describe("lecture and workshop pages: the admin's edit link", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("whoever holds lecture material (the job, a founder, the site owner) gets the content editor", () => {
    expect(contentEditPath({ material: true }, ID)).toBe(`/admin/content/${ID}`);
  });

  test("no material access (an editor of another job, members, guests, nothing) gets nothing", () => {
    expect(contentEditPath({ material: false }, ID)).toBeNull();
    expect(contentEditPath(null, ID)).toBeNull();
    expect(contentEditPath(undefined, ID)).toBeNull();
    expect(contentEditPath({ material: true }, "")).toBeNull();
  });

  test("both pages show the bar only through contentEditPath, with the server-side viewer", () => {
    for (const page of ["lectures", "workshops"]) {
      const src = readFileSync(resolve(ROOT, `src/app/[locale]/${page}/[slug]/page.tsx`), "utf8");
      expect(src, page).toMatch(/const viewer = [^;]*await requireMember\(/);
      expect(src, page).toMatch(/const editHref = contentEditPath\(viewer \? await getAdminAccess\(\) : null, event\.id\)/);
      expect(src, page).toMatch(/\{editHref && <AdminEditBar href=\{editHref\}/);
      expect(src, page).not.toMatch(/"use client"/);
    }
  });
});
