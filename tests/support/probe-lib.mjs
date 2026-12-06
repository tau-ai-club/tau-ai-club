// Dev helper for writing feature tests: a signed-in page against a running feature server (node tests/support/features-server.mjs).  import { open } from "./probe-lib.mjs"
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");
export async function open(persona, { width = 1440 } = {}) {
  const who = await (await fetch("http://127.0.0.1:3801/__who")).json();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const br = await chromium.launch({ args: ["--disable-gpu"] });
  const ctx = await br.newContext({ viewport: { width, height: 900 }, locale: "he-IL" });
  const email = who.personas[persona].email, sub = who.authId[persona];
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", email, exp: 4102444800 })}.sig`;
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: sub, email } })).toString("base64url"), domain: "localhost", path: "/" }, { name: "tau_member", value: "1", domain: "localhost", path: "/" }]);
  await ctx.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^tau_fb_popup:/.test(k) ? "1" : g.call(this, k); }; });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 200)));
  return { page, who, close: () => br.close(), url: (p) => "http://localhost:3800" + p };
}
export const texts = (page, sel = '[role="status"],[role="alert"]') => page.locator(sel).allInnerTexts().then((a) => a.filter(Boolean));
