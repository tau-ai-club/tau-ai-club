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
