import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { MIN_SESSIONS, lateTasks, lectureSquares, myOpenTasks, standing } from "../../src/lib/admin/home-rules";
import type { FounderTask } from "../../src/lib/founders";

// The management home, idea 4 "squares" (DECISIONS 01.12). Pure rules, plus source checks that the
// home reads only what the shipped permissions open and that the owner's view has no writes.

const root = path.join(__dirname, "..", "..");
const src = (p: string) => readFileSync(path.join(root, p), "utf8");
const TODAY = "2026-12-01";
const task = (id: string, o: Partial<FounderTask>): FounderTask =>
  ({ id, title: id, status: "todo", due_on: null, event_id: null, owners: ["me"], created_at: "", updated_at: "", ...o }) as FounderTask;

test.describe("management home: squares", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("the rule of 6: reached, on track, close, can't reach", () => {
    expect(MIN_SESSIONS).toBe(6);
    expect(standing(6, 0)).toBe("reached");
    expect(standing(7, 3)).toBe("reached");
    expect(standing(1, 9)).toBe("on_track");
    expect(standing(2, 5)).toBe("close"); // can miss one more
    expect(standing(2, 4)).toBe("close"); // must come to every one left
    expect(standing(1, 4)).toBe("cannot");
    expect(standing(0, 0)).toBe("cannot");
  });

  test("the next lecture: a square per linked task, done first, late marked", () => {
    const list = [
      task("a", { event_id: "ev", status: "todo", due_on: "2026-11-27" }),
      task("b", { event_id: "ev", status: "done" }),
      task("c", { event_id: "ev", status: "doing", due_on: "2026-12-04" }),
      task("d", { event_id: "other" }),
    ];
    const sq = lectureSquares(list, "ev", TODAY);
    expect(sq.map((s) => [s.id, s.status, s.late])).toEqual([
      ["b", "done", false],
      ["c", "doing", false],
      ["a", "todo", true],
    ]);
  });

  test("my tasks: mine and open, late first; the owner sees every late task instead", () => {
    const list = [
      task("mine-late", { due_on: "2026-11-20" }),
      task("mine-soon", { due_on: "2026-12-03", status: "doing" }),
      task("mine-done", { status: "done", due_on: "2026-11-01" }),
      task("theirs-late", { owners: ["x"], due_on: "2026-11-25" }),
    ];
    expect(myOpenTasks(list, "me", TODAY).map((t) => t.id)).toEqual(["mine-late", "mine-soon"]);
    expect(lateTasks(list, TODAY).map((t) => t.id).sort()).toEqual(["mine-late", "theirs-late"]);
  });

  test("reads only: tables full access already reads, no RPC, no write", () => {
    const lib = src("src/lib/admin/home.ts");
    expect(lib).not.toMatch(/\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(/);
    const tables = [...lib.matchAll(/\.from\("(\w+)"\)/g)].map((m) => m[1]).sort();
    expect(tables).toEqual(["attendance", "initiatives", "members"]);
    expect(src("src/lib/admin/home-rules.ts")).not.toMatch(/supabase|server-only|\.from\(/);
    // Members: names of active members only, never emails.
    expect(lib).toMatch(/from\("members"\)\.select\("id, full_name"\)\.eq\("status", "active"\)/);
  });

  test("the home: founders and the owner only; the owner gets no write controls", () => {
    const page = src("src/app/[locale]/admin/page.tsx");
    expect(page).toMatch(/if \(!access\.board\) redirect/);
    const home = src("src/app/[locale]/admin/home.tsx");
    // Tap-to-done and the new-task button only for a founder; the owner gets the view-only badge.
    expect(home).toMatch(/<MyTiles tiles=\{tiles\} moveTask=\{moveTask\} \/>/);
    expect(home).toMatch(/const mine = founder \? myOpenTasks/);
    expect(home).toMatch(/founder \? \(\s*<Link href=\{`\$\{TASKS_PATH\}\/new`\}/);
    expect(home).toMatch(/data-testid="read-only"/);
    // The tiles go through the board's founders-only action.
    expect(src("src/components/admin/home/my-tiles.tsx")).toMatch(/await moveTask\(/);
  });
});
