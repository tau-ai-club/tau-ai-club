// Dev helper: prints what a page offers (headings, links, buttons, test ids) as a given seeded person.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");
const [persona, ...paths] = process.argv.slice(2);
const who = await (await fetch("http://127.0.0.1:3801/__who")).json();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const br = await chromium.launch({ args: ["--disable-gpu"] });
const ctx = await br.newContext({ viewport: { width: Number(process.env.W) || 1440, height: 900 }, locale: "he-IL", timezoneId: "Asia/Jerusalem" });
if (persona !== "guest") {
  const email = persona === "outsider" ? "outsider@example.test" : who.personas[persona].email, sub = who.authId[persona];
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", email, exp: 4102444800 })}.sig`;
  await ctx.addCookies([{ name: "sb-127-auth-token", value: "base64-" + Buffer.from(JSON.stringify({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: sub, email } })).toString("base64url"), domain: "localhost", path: "/" }, { name: "tau_member", value: "1", domain: "localhost", path: "/" }]);
}
const p = await ctx.newPage();
for (const path of paths) {
  const r = await p.goto("http://localhost:3800" + path, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1800);
  const info = await p.evaluate(() => ({
    h: [...document.querySelectorAll("h1,h2")].map((e) => e.textContent.trim().replace(/\s+/g, " ")).slice(0, 10),
    ids: [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")))],
    links: [...document.querySelectorAll("main a")].map((a) => (a.textContent.trim().replace(/\s+/g, " ").slice(0, 40) + " → " + a.getAttribute("href"))).slice(0, 14),
    btns: [...document.querySelectorAll("main button")].map((b) => b.textContent.trim().replace(/\s+/g, " ").slice(0, 30)).filter(Boolean).slice(0, 14),
    inputs: [...document.querySelectorAll("main input,main textarea,main select")].map((i) => `${i.tagName.toLowerCase()}[${i.name || i.type}]`).slice(0, 14),
  }));
  console.log("###", path, "→", p.url().replace("http://localhost:3800", ""), r.status());
  console.log(JSON.stringify(info));
}
await br.close();
