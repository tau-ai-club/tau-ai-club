import { expect, test } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { commonInterests } from "../../src/lib/pair/common";
import { confirmedAfter } from "../../src/lib/pair/confirm-state";
import { PairMatrix } from "../../src/components/pair/pair-matrix";
import { canShow, showSlides, stepSlide } from "../../src/lib/pair/show";

// QA's three pAIr findings (notes pair-pr2-screens/REPORT.md, 23.11), pinned so they stay fixed.

test.describe("pAIr: what two members have in common", () => {
  test.skip(({ isMobile }) => isMobile, "pure function: desktop project only");

  test("degree and campus words never count as a shared interest (Hebrew)", () => {
    const pairs = [
      [{ program: "תואר ראשון, עיבוד אותות", faculty: "הנדסת חשמל" }, { program: "תואר שני", faculty: "הנדסה ביו-רפואית" }],
      [{ program: "תואר שלישי", faculty: "מתמטיקה" }, { program: "תואר ראשון", faculty: "כלכלה" }],
      [{ program: "MBA", bio_he: "סטודנטית בפקולטה לניהול באוניברסיטת תל אביב" }, { program: "תואר שני", bio_he: "לומד בתל אביב, שנה שנייה בתואר" }],
    ];
    for (const [a, b] of pairs) expect(commonInterests([a, b]), JSON.stringify([a, b])).toEqual([]);
  });

  test("degree and campus words never count as a shared interest (English)", () => {
    const a = { program: "BSc", bio_en: "Year 2 at Tel Aviv University, faculty of exact sciences." };
    const b = { program: "MSc", bio_en: "First year master's degree at TAU. Faculty of physics, a science degree." };
    expect(commonInterests([a, b])).toEqual([]);
    expect(commonInterests([{ program: "MBA" }, { program: "MBA" }])).toEqual([]);
    expect(commonInterests([{ program: "PhD" }, { program: "PhD" }])).toEqual([]);
  });

  // Yair's rule (PR 3): "מדעי"/"science" alone says nothing; the full phrase does.
  test("a lone מדעי / science is dropped, the full phrase is kept", () => {
    expect(commonInterests([{ faculty: "מדעי החיים" }, { faculty: "מדעי המדינה" }])).toEqual([]);
    expect(commonInterests([{ faculty: "מדעי המחשב" }, { faculty: "מדעי המחשב" }])).toEqual(["מדעי המחשב"]);
    expect(commonInterests([{ program: "Political science" }, { program: "Computer science" }])).toEqual([]);
    expect(commonInterests([{ program: "Computer science" }, { program: "computer science, minor in math" }])).toEqual(["computer science"]);
  });

  test("real interests still show, next to the degree words", () => {
    const he = commonInterests([
      { program: "תואר שני, למידת מכונה", bio_he: "אוהבת רובוטיקה וקפה" },
      { program: "תואר ראשון", bio_he: "מתעניין ברובוטיקה ובמודלי שפה" },
    ]);
    expect(he).toContain("רובוטיקה");
    expect(he.join(" ")).not.toMatch(/תואר|ראשון|שני/);
    const en = commonInterests([{ program: "PhD", bio_en: "I love robotics and chess" }, { program: "BA", bio_en: "Chess and robotics on weekends" }]);
    expect(en).toEqual(expect.arrayContaining(["robotics", "chess"]));
  });
});

test.describe("pAIr: 'the meeting happened' reads as done", () => {
  test.skip(({ isMobile }) => isMobile, "pure function: desktop project only");

  test("a successful press switches to done even when the server sends no time", () => {
    const now = new Date("2026-11-25T18:40:00Z");
    expect(confirmedAfter(true, null, now)).toBe(now.toISOString());
    expect(confirmedAfter(true, undefined, now)).toBe(now.toISOString());
    expect(confirmedAfter(true, "2026-11-25T18:39:00+00:00", now)).toBe("2026-11-25T18:39:00+00:00");
    expect(confirmedAfter(false, "2026-11-25T18:39:00+00:00", now)).toBeNull();
  });
});

test.describe("pAIr: the who-met-whom matrix on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone width only");

  // Phones get Yair's one-line-per-member list (matrix/page.tsx, PR 3) and the grid is hidden;
  // from sm up the grid shows, and where it's wider than the screen it scrolls in its own box.
  test("20 members: the page never scrolls sideways, at 390 or where the grid shows", async ({ page }) => {
    const names = ["אורי פרידמן", "איתי מזרחי", "גיא אוחיון", "דנה כהן", "יובל אברהם", "ליאור חזן", "מאיה שפירא", "מיכל ברק", "נועה לוי", "עומר בן-דוד"];
    const people = [...names, ...names.map((n) => n.replace(" ", "ה "))].map((full_name, i) => ({ id: `p${i}`, full_name }));
    const html = renderToStaticMarkup(
      createElement(PairMatrix, {
        people,
        count: (a: string, b: string) => ((a + b).length % 3 === 0 ? 1 : 0),
        labels: { caption: "Who met whom", cell: (a: string, b: string, n: number) => `${a} and ${b} met ${n} times`, cellNot: (a: string, b: string) => `${a} and ${b} haven't met` },
      }),
    );
    // A real page of the site, so the site's own CSS applies; then the grid goes where the admin page puts it.
    await page.goto("/");
    await page.locator("main").evaluate((main, markup) => {
      main.innerHTML = `<div class="mx-auto grid max-w-site grid-cols-[minmax(0,1fr)] gap-8 px-4"><div class="grid grid-cols-[minmax(0,1fr)] gap-6">${markup}</div></div>`;
    }, html);
    const box = page.getByTestId("pair-matrix-scroll");
    const measure = () =>
      page.evaluate(() => {
        const box = document.querySelector<HTMLElement>("[data-testid=pair-matrix-scroll]")!;
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, inner: box.scrollWidth - box.clientWidth };
      });

    await expect(box, "390: the grid gives way to the list").toBeHidden();
    expect((await measure()).page, "390: the page itself never scrolls sideways").toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 640, height: 900 });
    await expect(box, "640: the grid shows").toBeVisible();
    const m = await measure();
    expect(m.inner, "640: the grid is wider than the screen, so it scrolls inside its box").toBeGreaterThan(0);
    expect(m.page, "640: the page itself never scrolls sideways").toBeLessThanOrEqual(0);
  });
});

// The projection screen (/admin/pair/[eventId]/show, Yair 10.12): one slide per conversation, in a loop.
test.describe("pAIr: the projection screen", () => {
  test.skip(({ isMobile }) => isMobile, "pure function: desktop project only");

  const people = new Map([
    ["a", { full_name: "נועה ברק", photo_url: "stored/a", year: 2, faculty: "הנדסה", program: "הנדסת תעשייה וניהול" }],
    ["b", { full_name: "עידו שגיא", photo_url: null, year: null, faculty: null, program: "מדעי המחשב" }],
    ["c", { full_name: "שירה כץ", photo_url: null, year: 4, faculty: null, program: null }],
    ["d", { full_name: "אלון דהן", photo_url: null, year: null, faculty: null, program: null }],
  ]);
  const slides = (groups: { id: string; members: string[] }[]) =>
    showSlides(groups, (id) => people.get(id) ?? null, (url) => (url ? `signed:${url}` : null), (n) => `שנה ${n}`);

  test("only a published round with conversations can be shown", () => {
    expect(canShow(null)).toBe(false);
    expect(canShow({ status: "draft", groups: [{ id: "g1", members: ["a", "b"] }] })).toBe(false);
    expect(canShow({ status: "published", groups: [] })).toBe(false);
    expect(canShow({ status: "published", groups: [{ id: "g1", members: ["a", "b"] }] })).toBe(true);
  });

  test("one slide per conversation, in order, a trio stays one slide", () => {
    const s = slides([
      { id: "g1", members: ["a", "b"] },
      { id: "g2", members: ["c", "d", "b"] },
    ]);
    expect(s.map((x) => x.id)).toEqual(["g1", "g2"]);
    expect(s[0].people.map((p) => p.name)).toEqual(["נועה ברק", "עידו שגיא"]);
    expect(s[1].people).toHaveLength(3);
  });

  test("each person: name, signed photo, and only the profile parts that exist", () => {
    const [s] = slides([{ id: "g1", members: ["a", "b"] }]);
    expect(s.people[0]).toEqual({ id: "a", name: "נועה ברק", photo: "signed:stored/a", parts: ["שנה 2", "הנדסה", "הנדסת תעשייה וניהול"] });
    expect(s.people[1]).toEqual({ id: "b", name: "עידו שגיא", photo: null, parts: ["מדעי המחשב"] });
    const [t] = slides([{ id: "g2", members: ["c", "d"] }]);
    expect(t.people.map((p) => p.parts)).toEqual([["שנה 4"], []]);
  });

  test("someone no longer active is left out, and a conversation left with one person is dropped", () => {
    expect(slides([{ id: "g1", members: ["a", "gone"] }])).toEqual([]);
    const [s] = slides([{ id: "g2", members: ["a", "gone", "b"] }]);
    expect(s.people.map((p) => p.id)).toEqual(["a", "b"]);
  });

  test("next after the last slide goes back to the first, and back from the first goes to the last", () => {
    expect(stepSlide(0, 1, 3)).toBe(1);
    expect(stepSlide(2, 1, 3)).toBe(0);
    expect(stepSlide(0, -1, 3)).toBe(2);
    expect(stepSlide(5, 1, 3)).toBe(0);
    expect(stepSlide(0, 1, 0)).toBe(0);
  });
});
