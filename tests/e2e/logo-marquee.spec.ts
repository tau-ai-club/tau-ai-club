import { expect, test } from "@playwright/test";

// Home, "About the club", the "met with" row (DECISIONS 03.12, look C): the companies' logos in one white
// tone as a slow marquee: ~34s a loop, paused on hover and focus, static with reduced motion, names for
// screen readers once, and no sideways page scroll on a phone.
const NAMES = ["Herzog Fox & Neeman", "Aleph", "MongoDB", "Microsoft", "Google"];

for (const [prefix, label] of [
  ["", "בשנה שעברה נפגשנו עם"],
  ["/en", "Last year we met with"],
] as const) {
  test.describe(`${prefix || "/"}`, () => {
    test("each company once for a screen reader, the loop copies hidden; one white tone; loaded", async ({ page }) => {
      await page.goto(prefix || "/");
      const mq = page.getByTestId("logo-marquee");
      await expect(mq).toHaveCount(1);
      await expect(mq).toHaveAttribute("role", "group");
      await expect(mq).toHaveAttribute("aria-label", label);
      await mq.scrollIntoViewIfNeeded();
      // Accessible images: exactly the five names, once each (aria-hidden copies are out of the tree).
      const named = mq.getByRole("img");
      await expect(named).toHaveCount(NAMES.length);
      await expect(named).toHaveText(["", "", "", "", ""]);
      expect(await named.evaluateAll((els) => els.map((e) => e.getAttribute("alt")))).toEqual(NAMES);
      // Three hidden copies of five logos, empty alt text.
      const hidden = mq.locator('ul[aria-hidden="true"] img');
      await expect(hidden).toHaveCount(NAMES.length * 3);
      expect(await hidden.evaluateAll((els) => els.every((e) => e.getAttribute("alt") === ""))).toBe(true);
      // One white tone for all, and every file loads.
      const imgs = mq.locator("img");
      expect(await imgs.evaluateAll((els) => els.every((e) => getComputedStyle(e).filter === "brightness(0) invert(1)"))).toBe(true);
      await expect.poll(() => named.evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0))).toBe(true);
      // Not the old bold text names any more.
      for (const n of NAMES) await expect(page.locator("section li", { hasText: new RegExp(`^${n.replace(/[&.]/g, "\\$&")}$`) })).toHaveCount(0);
    });

    test("slow drift (34s), paused on hover and on focus", async ({ page, isMobile }) => {
      await page.goto(prefix || "/");
      const mq = page.getByTestId("logo-marquee");
      await mq.scrollIntoViewIfNeeded();
      const track = mq.locator(".logo-marquee-track");
      const css = (p: string) => track.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), p);
      expect(await css("animation-name")).toBe("logo-marquee");
      expect(await css("animation-duration")).toBe("34s");
      expect(await css("animation-iteration-count")).toBe("infinite");
      expect(await css("animation-play-state")).toBe("running");
      await mq.focus();
      expect(await css("animation-play-state")).toBe("paused");
      await page.mouse.move(0, 0);
      await mq.evaluate((el) => (el as HTMLElement).blur());
      expect(await css("animation-play-state")).toBe("running");
      if (!isMobile) {
        await mq.hover();
        expect(await css("animation-play-state")).toBe("paused");
      }
    });

    test("static with reduced motion: no animation, no copies, a wrapped row", async ({ browser, baseURL }) => {
      const ctx = await browser.newContext({ reducedMotion: "reduce", baseURL });
      const page = await ctx.newPage();
      await page.goto(prefix || "/");
      const mq = page.getByTestId("logo-marquee");
      await mq.scrollIntoViewIfNeeded();
      expect(await mq.locator(".logo-marquee-track").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
      await expect(mq.locator(".logo-marquee-copy").first()).toBeHidden();
      await expect(mq.locator("ul:not([aria-hidden]) img")).toHaveCount(NAMES.length);
      await ctx.close();
    });

    test("no sideways scroll", async ({ page }) => {
      await page.goto(prefix || "/");
      await page.getByTestId("logo-marquee").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}
