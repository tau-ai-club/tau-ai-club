import { expect, test } from "@playwright/test";

// /summit: the standalone "Builders Generation" landing page (public/summit). It must load with no
// console errors, every image must load, and the site's locale routing must leave it alone.
test("/summit serves the standalone page, images load, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  const res = await page.goto("/summit");
  expect(res?.status()).toBe(200);
  expect(res?.headers()["content-type"]).toContain("text/html");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  await expect
    .poll(() => page.evaluate(() => [...document.images].filter((i) => !(i.complete && i.naturalWidth > 0)).length))
    .toBe(0);
  expect(await page.evaluate(() => document.images.length)).toBeGreaterThan(20);
  expect(await page.locator('a[href^="https://www.linkedin.com/in/"]').count()).toBeGreaterThanOrEqual(10);
  expect(errors).toEqual([]);
});
