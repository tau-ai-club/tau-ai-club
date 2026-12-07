import { expect, test } from "@playwright/test";

// Home, "About the club", the partners row (03.12): Entrée Capital is their own logo, linking to
// their site in a new tab, with its name as the alt text. The TAU center stays a name.
for (const [prefix, newTab] of [
  ["", "(נפתח בכרטיסייה חדשה)"],
  ["/en", "(opens in a new tab)"],
] as const) {
  test(`${prefix || "/"}: Entrée Capital is a logo linking to their site in a new tab`, async ({ page }) => {
    await page.goto(prefix || "/");
    const link = page.getByTestId("partner-entree");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", "https://entreecap.com/");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    const img = link.locator("img");
    await expect(img).toHaveAttribute("alt", "Entrée Capital");
    await expect(img).toHaveAttribute("src", "/companies/entree-capital.svg");
    await expect(link).toContainText(newTab);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  });
}

// The TAU Entrepreneurship Center (03.12): the user's logo (white on clear, so it reads on the dark site)
// in place of its name, linking to the center's page on tau.ac.il in a new tab, with its name as the alt text.
for (const [prefix, newTab, alt] of [
  ["", "(נפתח בכרטיסייה חדשה)", "מרכז היזמות של אוניברסיטת תל אביב"],
  ["/en", "(opens in a new tab)", "TAU Entrepreneurship Center"],
] as const) {
  test(`${prefix || "/"}: the TAU Entrepreneurship Center is a logo linking to its page in a new tab`, async ({ page }) => {
    await page.goto(prefix || "/");
    const link = page.getByTestId("partner-tau");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", "https://www.tau.ac.il/entrepreneurship");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    const img = link.locator("img");
    await expect(img).toHaveAttribute("alt", alt);
    await expect(img).toHaveAttribute("src", "/companies/tau-entrepreneurship.png");
    await expect(link).toContainText(newTab);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    // The name is no longer plain text: the logo is the only thing there, named by its alt text.
    await expect(page.getByText(alt, { exact: true })).toHaveCount(0);
  });
}

// DECISIONS 0134d63: the "בשיתוף" partners strip lives in the site footer, so it shows once on every page, inside the
// footer; the "met with last year" strip is gone and there is no marquee.
for (const prefix of ["", "/en"]) {
  for (const route of ["/", "/lectures", "/login"]) {
    const path = prefix + (prefix && route === "/" ? "" : route);
    test(`${path}: the partners strip is once, inside the footer; no 'met with' strip`, async ({ page }) => {
      await page.goto(path);
      const state = await page.evaluate(() => {
        const all = document.querySelectorAll('[data-testid="club-partners"]');
        const p = all[0];
        return {
          one: all.length,
          inFooter: !!p && !!p.closest("footer"),
          noMarquee: document.querySelector('[data-testid="logo-marquee"]') === null,
        };
      });
      expect(state).toEqual({ one: 1, inFooter: true, noMarquee: true });
      await expect(page.getByText(/נפגשנו עם|we met with/i)).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

// DECISIONS 03.12 (follow-up): the partners line is centred in the middle of the page, label and logos.
for (const prefix of ["", "/en"]) {
  test(`${prefix || "/"}: the partners label and logos are centred horizontally`, async ({ page }) => {
    await page.goto(prefix || "/");
    const sec = page.getByTestId("club-partners");
    await sec.scrollIntoViewIfNeeded();
    const off = await sec.evaluate((el) => {
      const mid = window.innerWidth / 2;
      const centre = (n: Element) => {
        const r = n.getBoundingClientRect();
        return Math.abs((r.left + r.right) / 2 - mid);
      };
      return { label: centre(el.querySelector("p")!), logos: centre(el.querySelector("ul")!) };
    });
    expect(off.label).toBeLessThan(2);
    expect(off.logos).toBeLessThan(2);
  });
}
