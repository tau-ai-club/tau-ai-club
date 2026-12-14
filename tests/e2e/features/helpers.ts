import { expect, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";

/** What the feature backend seeded (tests/support/feature-seed.mjs): who exists and the ids tests need. */
export type Who = {
  ids: Record<string, string>;
  authId: Record<string, string>;
  personas: Record<string, { name: string; email: string; role: string }>;
  event: string;
  pastEvent: string;
  cohort: string;
  tasks: string[];
  files: { pdf: string; lesson: string };
  fakeIds: string[];
  initiatives: { clubInit: string; memberInit: string; waitingInit: string; returnedInit: string };
  toolSlug: string;
  projectSlug: string;
};
export type Persona = "member" | "member2" | "founder" | "founder2" | "owner" | "pair" | "material" | "editor" | "editor2" | "feedbackjob" | "outsider";

/** Some tests change what they touch (a pop-up answered once, a proposal sent): the phone run uses its own people and items. */
export const forProject = <T,>(info: { project: { name: string } }, desktop: T, mobile: T): T => (info.project.name === "desktop" ? desktop : mobile);

const DB = `http://127.0.0.1:${Number(process.env.FEATURES_DB_PORT) || 3801}`;
let cached: Who | null = null;
export async function who(): Promise<Who> {
  if (!cached) cached = (await (await fetch(`${DB}/__who`)).json()) as Who;
  return cached;
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/**
 * Signs a seeded person in without the log-in screen: the session cookie the backend accepts, plus the
 * member hint cookie the site's header islands read. (The log-in screen itself is "feature: log in …".)
 */
export async function signIn(context: BrowserContext, persona: Persona, opts: { popups?: boolean } = {}) {
  const w = await who();
  const email = persona === "outsider" ? "outsider@example.test" : w.personas[persona].email;
  const sub = w.authId[persona];
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", email, exp: 4102444800 })}.sig`;
  const value = "base64-" + Buffer.from(JSON.stringify({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: sub, email } })).toString("base64url");
  await context.clearCookies();
  // The one-time popups (feedback after a meeting, what is new) would sit on top of every page; they have their own tests.
  if (!opts.popups) await context.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k: string) { return /^tau_fb_popup:/.test(k) ? "1" : g.call(this, k); }; });
  await context.addCookies([
    { name: "sb-127-auth-token", value, domain: "localhost", path: "/" },
    { name: "tau_member", value: "1", domain: "localhost", path: "/" },
  ]);
}

/** A screenshot of the step, kept next to the test results (the report points at these). */
export async function shot(page: Page, info: TestInfo, name: string) {
  const file = info.outputPath(`${name.replace(/[^a-z0-9-]+/gi, "-")}.png`);
  await page.screenshot({ path: file, fullPage: false });
  await info.attach(name, { path: file, contentType: "image/png" });
}

/** No sideways scroll: the page is no wider than the screen. */
export async function expectNoOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "page scrolls sideways").toBeLessThanOrEqual(1);
}

/** The site's not-found page (what a person without access gets). */
export async function expectNotFound(page: Page) {
  await expect(page.getByTestId("not-found").or(page.getByText("404").first())).toBeVisible();
}

/** On a phone the header links can be behind a menu; this returns true when the viewport is phone-sized. */
export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 768;

/**
 * Waits until React has attached to an element (it has its __reactProps key). A click before that does nothing,
 * so a test that clicks right after page.goto() on a busy machine would leave a client-side toggle closed.
 */
export async function hydrated(locator: Locator) {
  await expect.poll(() => locator.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$"))), { message: "waiting for the page to hydrate", timeout: 30_000 }).toBe(true);
}

/** Opens the personal-area profile editor (the "edit" button folds it away) once the button is live. */
export async function openProfileEditor(page: Page) {
  const toggle = page.getByTestId("profile-edit-toggle");
  await hydrated(toggle);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}
