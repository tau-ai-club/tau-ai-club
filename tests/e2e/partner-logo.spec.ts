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
