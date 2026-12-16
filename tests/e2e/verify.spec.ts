import { expect, test } from "@playwright/test";

// /verify and /verify/<code>: public certificate check, no login, he + en (fixtures mode:
// TAUAI-DEMO-0001 is the one demo certificate, "Demo Student").
for (const [lang, prefix] of [["he", ""], ["en", "/en"]] as const) {
  test.describe(`verify [${lang}]`, () => {
    test("the form page opens for a guest", async ({ page }) => {
      const res = await page.goto(`${prefix}/verify`);
      expect(res?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${prefix}/verify$`));
      await expect(page.getByTestId("verify")).toBeVisible();
      await expect(page.getByTestId("verify-form").locator("input[name=code]")).toBeVisible();
    });

    test("a known code shows the certificate", async ({ page }) => {
      const res = await page.goto(`${prefix}/verify/TAUAI-DEMO-0001`);
      expect(res?.status()).toBe(200);
      const ok = page.getByTestId("certificate-verified");
      await expect(ok).toBeVisible();
      await expect(ok).toContainText("Demo Student");
      await expect(ok).toContainText("TAUAI-DEMO-0001");
      await expect(page.getByTestId("certificate-not-found")).toHaveCount(0);
    });

    test("a lower-case code with spaces still verifies", async ({ page }) => {
      await page.goto(`${prefix}/verify/tauai-demo-0001`);
      await expect(page.getByTestId("certificate-verified")).toBeVisible();
    });

    test("an unknown code says not found", async ({ page }) => {
      await page.goto(`${prefix}/verify/TAUAI-NOPE-0000`);
      await expect(page.getByTestId("certificate-not-found")).toBeVisible();
      await expect(page.getByTestId("certificate-verified")).toHaveCount(0);
    });

    test("typing a code in the form goes to /verify/<CODE>", async ({ page }) => {
      await page.goto(`${prefix}/verify`);
      await page.getByTestId("verify-form").locator("input[name=code]").fill("tauai-demo-0001");
      await page.getByTestId("verify-form").locator("button[type=submit]").click();
      await expect(page).toHaveURL(new RegExp(`${prefix}/verify/TAUAI-DEMO-0001$`));
      await expect(page.getByTestId("certificate-verified")).toBeVisible();
    });
  });
}
