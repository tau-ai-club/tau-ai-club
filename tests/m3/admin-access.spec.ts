import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { allows, type AdminAccess, type AdminArea } from "../../src/lib/auth/access";

// Who may do what in admin (DECISIONS 30.11, the top rows): founders and the site owner everything,
// an editor only their own job (lecture material or pAIr), an editor with no job nothing. The
// database side for every role is in scripts/rls-admin-access.mjs and scripts/rls-founders.mjs
// (pnpm db:check). These check the app keeps its side: each page and action asks for its area.

const root = path.join(__dirname, "..", "..");
const src = (p: string) => readFileSync(path.join(root, p), "utf8");
const MIGRATION = "supabase/migrations/20261130200000_admin_access.sql";
const ADMIN = "src/app/[locale]/admin";
const files = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(path.join(root, p)).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

const A = (full: boolean, material: boolean, pair: boolean, attendance = full, photos = full, tools = full, feedback = full, attendanceEdit = false): AdminAccess => ({ full, material, pair, attendance, attendanceEdit, photos, tools, feedback, founder: false, board: false });
const AREAS: AdminArea[] = ["full", "material", "pair", "attendance", "photos", "tools", "feedback", "any", "attendanceEdit"];

test.describe("Admin access: areas", () => {
  test.skip(({ isMobile }) => isMobile, "pure check: desktop project only");

  test("allows(): full sees everything, a job only its own, nobody else anything", () => {
    expect(AREAS.map((a) => allows(A(true, true, true), a))).toEqual([true, true, true, true, true, true, true, true, false]);
    expect(AREAS.map((a) => allows(A(false, true, false), a))).toEqual([false, true, false, false, false, false, false, true, false]);
    expect(AREAS.map((a) => allows(A(false, false, true), a))).toEqual([false, false, true, false, false, false, false, true, false]);
    // The attendance job (DECISIONS 02.12): attendance and nothing else.
    expect(AREAS.map((a) => allows(A(false, false, false, true), a))).toEqual([false, false, false, true, false, false, false, true, false]);
    // The photos job (DECISIONS 03.12): photos and nothing else.
    expect(AREAS.map((a) => allows(A(false, false, false, false, true), a))).toEqual([false, false, false, false, true, false, false, true, false]);
    // The tools job (DECISIONS 04.12): the Toolbox admin and nothing else.
    expect(AREAS.map((a) => allows(A(false, false, false, false, false, true), a))).toEqual([false, false, false, false, false, true, false, true, false]);
    // The feedback job (DECISIONS 06.12): the anonymous feedback results and nothing else.
    expect(AREAS.map((a) => allows(A(false, false, false, false, false, false, true), a))).toEqual([false, false, false, false, false, false, true, true, false]);
    // The attendance EDITOR (DECISIONS 13.12): holds the job's edit right, which nothing else implies; even full access does not have it.
    expect(AREAS.map((a) => allows(A(false, false, false, true, false, false, false, true), a))).toEqual([false, false, false, true, false, false, false, true, true]);
    expect(allows(A(true, true, true), "attendanceEdit")).toBe(false);
    expect(AREAS.map((a) => allows(A(false, false, false), a))).toEqual([false, false, false, false, false, false, false, false, false]);
  });

  test("the migration: full = founder or owner, jobs by member id, pAIr RPCs per job, no owner API", () => {
    const sql = src(MIGRATION);
    expect(sql).toMatch(/create or replace function public\.is_admin\(\)[\s\S]*?select public\.is_founder\(\) or public\.is_site_owner\(\)/);
    expect(sql).toMatch(/revoke all on public\.site_owners, public\.admin_jobs from public, anon, authenticated;/);
    expect(sql).not.toMatch(/grant [^;]*on public\.site_owners/);
    expect(sql).toMatch(/grant select on public\.admin_jobs to authenticated;/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*admin_jobs/);
    // The six admin_pair_* RPCs now check the pAIr job, and none checks plain admin any more.
    const pair = sql.slice(sql.indexOf("create or replace function public.admin_pair_open_round"), sql.indexOf("-- The founders' board"));
    expect((pair.match(/perform public\.assert_admin_job\('pair'\);/g) ?? []).length).toBe(6);
    expect(pair).not.toMatch(/assert_admin\(\)/);
    // Material: content, files and the bucket.
    for (const t of ["event_content", "event_files"]) {
      expect(sql).toMatch(new RegExp(`on public\\.${t} for all to authenticated\\s+using \\(\\(select public\\.has_admin_job\\('material'\\)\\)\\)`));
    }
    expect((sql.match(/bucket_id = 'event-files' and \(select public\.has_admin_job\('material'\)\)/g) ?? []).length).toBe(5);
    // Nothing else is re-opened to a job.
    const reopened = new Set([...sql.matchAll(/on (?:public|storage)\.(\w+)\s+for (?:select|insert|update|delete|all)/g)].map((m) => m[1]));
    expect(reopened).toEqual(
      new Set(["admin_jobs", "events", "event_content", "event_files", "objects", "pair_rounds", "pair_round_people", "pair_groups", "pair_group_members", "pair_confirms", "members", "attendance", "founders", "founder_tasks", "founder_task_owners", "founder_task_comments", "founder_activity"]),
    );
    // What pAIr reads of members and attendance is read only.
    expect(sql).toMatch(/on public\.members for select to authenticated\s+using \(status = 'active' and \(select public\.has_admin_job\('pair'\)\)\)/);
    expect(sql).toMatch(/on public\.attendance for select to authenticated\s+using \(\(select public\.has_admin_job\('pair'\)\)\)/);
    // The owner only reads the board: no board write is redefined here (they stay assert_founder).
    expect(sql).not.toMatch(/function public\.founder_(create_task|update_task|set_status|delete_task|add_comment|delete_comment|set_founder)/);
  });

  test("viewer: one database call decides; requireAdmin and adminClient default to full access", () => {
    const v = src("src/lib/auth/viewer.ts");
    expect(v).toMatch(/rpc\("my_admin_access"\)/);
    expect(v).toMatch(/export async function requireAdmin\(path: string, area: AdminArea = "full"\)/);
    expect(v).toMatch(/export async function adminClient\(area: AdminArea = "full"\)/);
    expect(v).not.toMatch(/role !== "admin"/);
  });

  test("every admin page and action asks for its area: material, pAIr, or full (the default)", () => {
    for (const f of files(ADMIN)) {
      const rel = f.slice(ADMIN.length + 1);
      // Not pages or actions: the chrome, the menu list, and the board's loader and view (pages guard them).
      if (["layout.tsx", "menu.ts", "home.tsx", "tasks/board.tsx", "tasks/load.ts"].includes(rel)) continue;
      const s = src(f);
      if (rel.startsWith("tasks/") || rel.startsWith("checklist/") || rel === "guide-actions.ts") {
        // The founders' work: founders, and the site owner read-only (board, a task, the checklist);
        // the setup guide's actions are founders only.
        expect(s, rel).toMatch(/await (requireFounder|founderClient)\(/);
        expect(s, rel).not.toMatch(/requireAdmin|adminClient/);
        continue;
      }
      const want = rel.startsWith("content/")
        ? '"material"'
        : rel.startsWith("pair/")
          ? '"pair"'
          : rel === "events/attendance-actions.ts"
            ? '"attendanceEdit"' // uploads and Luma links: the editor only (13.12)
            : rel.startsWith("attendance/")
            ? '"attendance"'
            : rel.startsWith("photos/")
              ? '"photos"'
              : null;
      const guards = [...s.matchAll(/await (?:requireAdmin|adminClient)\(([^)]*)\)/g)];
      expect(guards.length, rel).toBeGreaterThan(0);
      for (const g of guards) {
        const args = g[1];
        if (rel === "page.tsx") expect(args, rel).toBe('"/admin", "any"');
        else if (want) expect(args.endsWith(want), `${rel}: ${g[0]}`).toBe(true);
        else if (rel === "members/actions.ts" && args === '"attendanceEdit"') continue; // removing a Luma link is attendance editing (13.12): the editor only
        else expect(/"(material|pair|attendance|attendanceEdit|photos|any)"/.test(args), `${rel}: ${g[0]} must be full access`).toBe(false);
      }
    }
  });

  test("the management home sends an editor to their own job; the menu shows only their parts", () => {
    const home = src(`${ADMIN}/page.tsx`);
    expect(home).toMatch(/if \(!access\.board\) redirect\(\{ href: access\.material \? "\/admin\/content" : access\.pair \? "\/admin\/pair" : access\.attendance \? "\/admin\/attendance" : access\.photos \? "\/admin\/photos" : access\.tools \? "\/admin\/toolbox" : "\/admin\/feedback", locale \}\);/);
    const layout = src(`${ADMIN}/layout.tsx`);
    expect(layout).toMatch(/\.filter\(\(p\) => access\[p\.area\]\)/);
    const menu = src(`${ADMIN}/menu.ts`);
    expect(menu).toMatch(/href: "\/admin\/pair"[^}]*area: "pair"/);
    expect(menu).toMatch(/href: "\/admin\/content"[^}]*area: "material"/);
    expect(menu).toMatch(/href: "\/admin", key: "overviewTab", area: "board"/);
    expect(menu).toMatch(/href: "\/admin\/tasks", key: "tasksTab", area: "board"/);
    expect(menu).toMatch(/href: "\/admin\/attendance"[^}]*area: "attendance"/);
    expect(menu).toMatch(/href: "\/admin\/photos"[^}]*area: "photos"/);
    expect(menu).toMatch(/href: "\/admin\/feedback"[^}]*area: "feedback"/);
    expect((menu.match(/area: "full"/g) ?? []).length).toBe(7);
  });

  test("the attendance job (DECISIONS 02.12): its screens link no full-admin page, the export asks the database", () => {
    // The event's admin page is full access only: for the job it's plain text (EventLink).
    for (const f of [`${ADMIN}/attendance/page.tsx`, `${ADMIN}/attendance/[memberId]/page.tsx`, "src/components/admin/attendance/session-uploads.tsx"]) {
      expect(src(f), f).not.toMatch(/href=\{`\/admin\/(events|members|venues)/);
      expect(src(f), f).toMatch(/<EventLink/);
    }
    const link = src("src/components/admin/attendance/event-link.tsx");
    expect(link).toMatch(/const \{ full \} = await getAdminAccess\(\);\s+if \(!full\)/);
    const route = src("src/app/api/admin/attendance/route.ts");
    expect(route).toMatch(/rpc\("my_admin_access"\)/);
    expect(route).toMatch(/row\?\.attendance !== true && row\?\.full_access !== true\) return apply\(forbidden\(\)\)/);
    // Any admin access, the header link and the log-in page included, counts the job.
    for (const f of ["src/components/site/admin-nav-action.ts", "src/app/[locale]/login/page.tsx", `${ADMIN}/layout.tsx`]) expect(src(f), f).toMatch(/allows\(a(ccess)?, "any"\)/);
  });

  test("the founders' board: the owner reads it; only founders get the form, the founders list and /new", () => {
    const board = src(`${ADMIN}/tasks/board.tsx`);
    expect(board).toMatch(/\{founder && <FoundersPanel/);
    expect(board).toMatch(/moveTask=\{founder \? moveTask : undefined\} readOnly=\{!founder\}/);
    expect(src(`${ADMIN}/tasks/page.tsx`)).toMatch(/requireFounder\("\/admin\/tasks", \{ owner: true \}\)/);
    const task = src(`${ADMIN}/tasks/[id]/page.tsx`);
    expect(task).toMatch(/requireFounder\(`\/admin\/tasks\/\$\{id\}`, \{ owner: true \}\)/);
    expect(task).toMatch(/\{founder && \(\s*<TaskForm/);
    expect(task).toMatch(/addComment=\{founder \? addComment : undefined\}[\s\S]*?readOnly=\{!founder\}/);
    expect(src(`${ADMIN}/tasks/new/page.tsx`)).toMatch(/requireFounder\("\/admin\/tasks\/new"\)/);
  });

  test("one management area (DECISIONS 01.12): squares home, the board at /admin/tasks, old addresses forward", () => {
    const home = src(`${ADMIN}/page.tsx`);
    expect(home).toMatch(/import \{ ManageHome as HomeView \} from "\.\/home";/);
    expect(home).toMatch(/await requireAdmin\("\/admin", "any"\)/);
    const cfg = src("next.config.ts");
    expect(cfg).toMatch(/source: `\$\{p\}\/founders`, destination: `\$\{p\}\/admin\/tasks`/);
    expect(cfg).toMatch(/source: `\$\{p\}\/founders\/:path\+`, destination: `\$\{p\}\/admin\/tasks\/:path\+`/);
    expect(cfg).toMatch(/\["", "\/en"\]\.flatMap/);
    expect(() => readdirSync(path.join(root, "src/app/[locale]/founders"))).toThrow();
  });

  test("no viewer role checks left in the app: the role alone grants nothing", () => {
    for (const dir of ["src/app", "src/components", "src/lib"]) {
      for (const f of files(dir)) expect(src(f), f).not.toMatch(/member\??\.role (===|!==) "admin"/);
    }
  });
});
