// Feature-test backend (tests/playwright.features.config.ts): the repo real migrations on PGlite (no Docker), served
// as a small PostgREST-shaped API with Supabase-like auth and storage. RLS runs for real, as the signed-in persona.
// Fake people only; nothing here talks to a real Supabase project. Seeds: ./feature-seed.mjs.
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import http from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.env.REPO || process.cwd();
import { seed } from "./feature-seed.mjs";
const PORT = Number(process.env.FEATURE_DB_PORT || process.env.MOCK_PORT);
const db = new PGlite({ extensions: { citext } });

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin nologin;
  create schema auth; create schema extensions;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz);
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema extensions to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text not null unique, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text not null, owner_id text, created_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects enable row level security; alter table storage.buckets enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
`);
const migDir = join(ROOT, "supabase", "migrations");
for (const f of readdirSync(migDir).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(join(migDir, f), "utf8"));
await db.exec(readFileSync(join(ROOT, "supabase", "seed.sql"), "utf8"));
await db.exec(readFileSync(join(ROOT, "supabase", "seed-m3-content.sql"), "utf8"));


const who = await seed(db);
const store = who.storage;
const track = (bucket, key) => serial(async () => { await db.query("insert into storage.buckets (id, name) values ($1, $1) on conflict do nothing", [bucket]); await db.query("insert into storage.objects (bucket_id, name) values ($1, $2) on conflict (bucket_id, name) do nothing", [bucket, key]); });
const untrack = (bucket, key) => serial(() => db.query("delete from storage.objects where bucket_id = $1 and name = $2", [bucket, key]));
for (const k of store.keys()) { const i = k.indexOf("/"); const bucket = k.slice(0, i), key = k.slice(i + 1); await db.query("insert into storage.buckets (id, name) values ($1, $1) on conflict do nothing", [bucket]); await db.query("insert into storage.objects (bucket_id, name) values ($1, $2) on conflict (bucket_id, name) do nothing", [bucket, key]); }
const PERSONAS = who.personas, authId = who.authId, ids = who.ids;

// ---------------- PostgREST-shaped shim ----------------
let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const fks = (await db.query(`select c.conname, c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
  (select array_agg(a.attname order by x.ord) from unnest(c.conkey) with ordinality x(attnum, ord) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.attnum) as ccols,
  (select array_agg(a.attname order by x.ord) from unnest(c.confkey) with ordinality x(attnum, ord) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = x.attnum) as pcols
  from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)).rows.map((r) => ({ ...r, child: r.child.replace(/^public\./, ""), parent: r.parent.replace(/^public\./, "") }));

function splitTop(s) { const out = []; let d = 0, cur = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur); return out.map((x) => x.trim()).filter(Boolean); }
function parseSelect(sel) {
  return splitTop(sel || "*").map((item) => {
    const m = /^(?:([\w]+):)?([\w]+)((?:![\w]+)*)\((.*)\)$/s.exec(item);
    if (m) { const hints = m[3].split("!").filter(Boolean); return { rel: m[2], alias: m[1] || m[2], inner: hints.includes("inner"), hint: hints.find((h) => h !== "inner" && h !== "left") || null, children: parseSelect(m[4]) }; }
    const jp = /^(?:([\w]+):)?([\w]+)->>([\w]+)$/.exec(item);
    if (jp) return { col: jp[2], jkey: jp[3], alias: jp[1] || jp[3] };
    const a = /^([\w]+):([\w]+)$/.exec(item);
    return a ? { col: a[2], alias: a[1] } : { col: item };
  });
}
let pn = 0;
function build(table, nodes, tAlias) {
  const parts = [];
  const exists = [];
  for (const nd of nodes) {
    if (!nd.rel && nd.jkey) { parts.push(`${tAlias}.${q(nd.col)} ->> '${nd.jkey.replace(/'/g, "''")}' as ${q(nd.alias)}`); continue; }
    if (!nd.rel) { parts.push(nd.col === "*" ? `${tAlias}.*` : nd.alias ? `${tAlias}.${q(nd.col)} as ${q(nd.alias)}` : `${tAlias}.${q(nd.col)}`); continue; }
    const cands = fks.filter((f) => (f.child === table && f.parent === nd.rel) || (f.parent === table && f.child === nd.rel));
    let f = nd.hint ? cands.find((c) => c.conname === nd.hint || (c.ccols || []).includes(nd.hint)) : null;
    if (!f) f = cands.length === 1 ? cands[0] : cands.find((c) => c.child === table) || cands[0];
    if (!f) throw new Error(`no relationship ${table} -> ${nd.rel}`);
    const rAlias = "r" + pn++;
    const toOne = f.child === table && f.parent === nd.rel;
    const cond = toOne ? f.ccols.map((c, i) => `${rAlias}.${q(f.pcols[i])} = ${tAlias}.${q(c)}`).join(" and ") : f.pcols.map((c, i) => `${rAlias}.${q(f.ccols[i])} = ${tAlias}.${q(c)}`).join(" and ");
    const inner = build(nd.rel, nd.children, rAlias);
    const sub = `select ${inner.select} from public.${q(nd.rel)} ${rAlias} where ${cond}`;
    parts.push(toOne ? `(select to_jsonb(s${rAlias}) from (${sub}) s${rAlias} limit 1) as ${q(nd.alias)}` : `coalesce((select jsonb_agg(to_jsonb(s${rAlias})) from (${sub}) s${rAlias}), '[]'::jsonb) as ${q(nd.alias)}`);
    if (nd.inner) exists.push(`exists (select 1 from public.${q(nd.rel)} ${rAlias}x where ${cond.split(rAlias).join(rAlias + "x")})`);
  }
  return { select: parts.join(", "), exists };
}
function filters(params, tAlias, args, table) {
  const where = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    let neg = false, val = v;
    if (val.startsWith("not.")) { neg = true; val = val.slice(4); }
    const m = /^(eq|neq|lte|gte|lt|gt|is|in|like|ilike)\.(.*)$/s.exec(val);
    if (!m) continue;
    let col = `${tAlias}.${q(k)}`;
    let embedAlias = null, embedRel = null;
    if (k.includes(".")) { const [rel, c] = k.split("."); embedRel = rel; embedAlias = "ef" + args.length; col = `${embedAlias}.${q(c)}`; }
    let expr;
    if (m[1] === "is") expr = `${col} is ${m[2] === "null" ? "null" : m[2]}`;
    else if (m[1] === "in") { const items = m[2].replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/^"|"$/g, "")); expr = items.length ? `${col} in (${items.map((x) => (args.push(x), `$${args.length}`)).join(",")})` : "false"; }
    else { args.push(m[2].replace(/%/g, m[1].includes("like") ? "%" : "%")); const op = { eq: "=", neq: "<>", lte: "<=", gte: ">=", lt: "<", gt: ">", like: "like", ilike: "ilike" }[m[1]]; expr = `${col} ${op} $${args.length}`; }
    if (embedRel) {
      const cands = fks.filter((f) => (f.child === table && f.parent === embedRel) || (f.parent === table && f.child === embedRel));
      const f = cands.find((c) => c.child === table) || cands[0];
      if (!f) throw new Error(`no relationship ${table} -> ${embedRel}`);
      const toOne = f.child === table;
      const cond = toOne ? f.ccols.map((c, i) => `${embedAlias}.${q(f.pcols[i])} = ${tAlias}.${q(c)}`).join(" and ") : f.pcols.map((c, i) => `${embedAlias}.${q(f.ccols[i])} = ${tAlias}.${q(c)}`).join(" and ");
      expr = `exists (select 1 from public.${q(embedRel)} ${embedAlias} where ${cond} and ${neg ? `not (${expr})` : expr})`;
      where.push(expr);
      continue;
    }
    where.push(neg ? `not (${expr})` : expr);
  }
  return where;
}
const claimsOf = (req) => {
  try { const t = (req.headers.authorization || "").replace(/^Bearer\s+/i, ""); const p = JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()); return p?.email ? p : null; } catch { return null; }
};
async function withRole(req, fn) {
  const c = claimsOf(req);
  return serial(async () => {
    await db.query("begin");
    try {
      await db.exec(`set local role ${c ? "authenticated" : "anon"}`);
      await db.query("select set_config('request.jwt.claims', $1, true)", [c ? JSON.stringify({ sub: c.sub, email: c.email, role: "authenticated", aud: "authenticated" }) : ""]);
      const out = await fn();
      await db.query("commit");
      return out;
    } catch (e) { await db.query("rollback"); throw e; }
  });
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "access-control-expose-headers": "*" };
const send = (res, code, body, extra = {}) => { res.writeHead(code, { "content-type": "application/json", ...CORS, ...extra }); res.end(body === undefined ? "" : JSON.stringify(body)); };
const pgErr = (e) => ({ code: e.code || "P0001", message: e.message, details: e.detail || null, hint: null });

async function rpcCall(name, body) {
  const meta = (await db.query(`select p.proargnames as names, (select array_agg(format_type(t, null)) from unnest(p.proargtypes) t) as types, p.proretset as retset
    from pg_proc p where p.proname = $1 and p.pronamespace = 'public'::regnamespace order by p.pronargs desc limit 1`, [name])).rows[0];
  if (!meta) throw Object.assign(new Error("function not found: " + name), { code: "PGRST202" });
  const args = [], named = [];
  for (const [k, v] of Object.entries(body || {})) {
    const idx = (meta.names || []).indexOf(k); const type = meta.types?.[idx] || "";
    let val = v;
    if (/json/.test(type)) val = JSON.stringify(v); else if (type.endsWith("[]") && Array.isArray(v)) val = "{" + v.map((x) => `"${String(x).replace(/"/g, '\\"')}"`).join(",") + "}";
    args.push(val); named.push(`${q(k)} => $${args.length}`);
  }
  const call = `public.${q(name)}(${named.join(", ")})`;
  if (meta.retset) return (await db.query(`select to_jsonb(x) as j from ${call} x`, args)).rows.map((r) => r.j);
  return (await db.query(`select to_jsonb(${call}) as j`, args)).rows[0].j;
}

function filePart(buf, ct) {
  const m = /boundary=([^;]+)/i.exec(ct);
  if (!m) return { body: buf, type: ct || "application/octet-stream" };
  const b = Buffer.from("--" + m[1].replace(/^"|"$/g, ""));
  const parts = [];
  let i = buf.indexOf(b);
  while (i >= 0) { const j = buf.indexOf(b, i + b.length); if (j < 0) break; parts.push(buf.subarray(i + b.length, j)); i = j; }
  for (const p of parts) {
    const h = p.indexOf("\r\n\r\n");
    const head = p.subarray(0, h).toString("utf8");
    if (/filename=/i.test(head) || /name="(file|"")"/.test(head) || parts.length === 1) {
      const type = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] || "application/octet-stream";
      return { body: p.subarray(h + 4, p.length - 2), type };
    }
  }
  const p = parts[parts.length - 1] || buf; const h = p.indexOf("\r\n\r\n");
  return { body: p.subarray(h + 4, p.length - 2), type: "application/octet-stream" };
}

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const chunks = [];
  req.on("data", (d) => chunks.push(d));
  req.on("end", async () => {
    const rawBuf = Buffer.concat(chunks);
    const raw = rawBuf.toString("utf8");
    try {
      if (req.method === "OPTIONS") return send(res, 204);
      if (u.pathname === "/__who") return send(res, 200, { ids, authId, personas: PERSONAS, event: who.event, pastEvent: who.pastEvent, cohort: who.cohort, tasks: who.tasks, files: who.files, fakeIds: who.fakeIds, initiatives: who.initiatives, toolSlug: who.toolSlug, projectSlug: who.projectSlug });
      if (u.pathname === "/__reset-flags") { who.flags = {}; return send(res, 200, {}); }
      if (u.pathname === "/auth/v1/user") {
        const c = claimsOf(req);
        const row = c && (await db.query("select id, email from auth.users where email = $1", [c.email])).rows[0];
        if (!row) return send(res, 401, { message: "bad jwt" });
        return send(res, 200, { id: row.id, aud: "authenticated", role: "authenticated", email: row.email, email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
      }
      if (u.pathname === "/auth/v1/otp") return send(res, 200, {});
      if (u.pathname === "/auth/v1/verify") {
        const b = raw ? JSON.parse(raw) : {};
        const row = (await db.query("select id, email from auth.users where lower(email) = lower($1)", [String(b.email || "")])).rows[0];
        if (!row || String(b.token) !== "123456") return send(res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
        const t64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
        const jwt = t64({ alg: "HS256", typ: "JWT" }) + "." + t64({ sub: row.id, role: "authenticated", aud: "authenticated", email: row.email, exp: 4102444800 }) + ".sig";
        return send(res, 200, { access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: 4102444800, refresh_token: "r", user: { id: row.id, aud: "authenticated", role: "authenticated", email: row.email, email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } });
      }
      if (u.pathname.startsWith("/auth/v1/")) return send(res, 200, {});
      if (u.pathname.startsWith("/storage/v1/")) {
        let after = u.pathname.slice("/storage/v1/object/".length);
        const isUpload = after.startsWith("upload/sign/");
        if (isUpload) after = after.slice("upload/sign/".length);
        const parts = after.split("/").filter((x, i) => !(i === 0 && ["authenticated", "sign", "public"].includes(x)));
        const m = u.pathname.startsWith("/storage/v1/object/") && parts.length ? [null, parts[0], parts.slice(1).join("/")] : null;
        const isSign = u.pathname.startsWith("/storage/v1/object/sign/");
        if (m) {
          const bucket = m[1], key = m[2] ? decodeURIComponent(m[2]) : "";
          if (req.method === "POST" && isUpload) return send(res, 200, { url: "/object/upload/sign/" + bucket + "/" + encodeURI(key) + "?token=t" });
          if (req.method === "POST" && isSign && !key) { const j = JSON.parse(raw); return send(res, 200, (j.paths || []).map((p) => ({ path: p, signedURL: "/object/sign/" + bucket + "/" + encodeURI(p) + "?token=t", error: null }))); }
          if (req.method === "POST" && isSign) return send(res, 200, { signedURL: "/object/sign/" + bucket + "/" + encodeURI(key) + "?token=t" });
          if (req.method === "DELETE") { const j = raw ? JSON.parse(raw) : {}; for (const p of j.prefixes || []) { store.delete(bucket + "/" + p); await untrack(bucket, p); } return send(res, 200, []); }
          if (req.method === "POST" || req.method === "PUT") { const f = filePart(rawBuf, req.headers["content-type"] || ""); store.set(bucket + "/" + key, f); await track(bucket, key); return send(res, 200, { Key: bucket + "/" + key, Id: "1" }); }
          const o = store.get(bucket + "/" + key);
          if (!o) return send(res, 404, { message: "not found" });
          res.writeHead(200, { "content-type": o.type, ...CORS }); return res.end(o.body);
        }
        return send(res, 200, {});
      }
      if (u.pathname.startsWith("/rest/v1/rpc/")) {
        const out = await withRole(req, () => rpcCall(u.pathname.split("/").pop(), raw ? JSON.parse(raw) : {}));
        return send(res, 200, out ?? null);
      }
      if (u.pathname.startsWith("/rest/v1/")) {
        const table = u.pathname.split("/").pop();
        const prefer = req.headers.prefer || "";
        const wantObject = (req.headers.accept || "").includes("vnd.pgrst.object");
        const out = await withRole(req, async () => {
          const args = [];
          if (req.method === "GET" || req.method === "HEAD") {
            const nodes = parseSelect(u.searchParams.get("select"));
            const b = build(table, nodes, "t");
            const where = [...filters(u.searchParams, "t", args, table), ...b.exists];
            let sql = `select to_jsonb(x) as j from (select ${b.select} from public.${q(table)} t${where.length ? " where " + where.join(" and ") : ""}`;
            const ord = u.searchParams.get("order");
            if (ord) sql += " order by " + ord.split(",").map((o) => { const [c, d, nl] = o.split("."); return `t.${q(c)} ${d === "desc" ? "desc" : "asc"}${nl === "nullsfirst" ? " nulls first" : nl === "nullslast" ? " nulls last" : ""}`; }).join(", ");
            if (u.searchParams.get("limit")) sql += ` limit ${Number(u.searchParams.get("limit"))}`;
            sql += ") x";
            const rows = (await db.query(sql, args)).rows.map((r) => r.j);
            return { rows };
          }
          const body = raw ? JSON.parse(raw) : {};
          if (req.method === "POST") {
            const list = [].concat(body);
            const cols = [...new Set(list.flatMap((r) => Object.keys(r)))];
            const vals = [];
            const tuples = list.map((r) => "(" + cols.map((c) => (vals.push(r[c] === undefined ? null : typeof r[c] === "object" && r[c] !== null ? JSON.stringify(r[c]) : r[c]), `$${vals.length}`)).join(",") + ")").join(",");
            let sql = `insert into public.${q(table)} (${cols.map(q).join(",")}) values ${tuples}`;
            const oc = u.searchParams.get("on_conflict");
            if (oc) sql += ` on conflict (${oc.split(",").map(q).join(",")}) ` + (prefer.includes("ignore-duplicates") ? "do nothing" : `do update set ${cols.filter((c) => !oc.split(",").includes(c)).map((c) => `${q(c)} = excluded.${q(c)}`).join(",") || `${q(oc.split(",")[0])} = excluded.${q(oc.split(",")[0])}`}`);
            sql += " returning to_jsonb(" + q(table) + ".*) as j";
            return { rows: (await db.query(sql, vals)).rows.map((r) => r.j), status: 201 };
          }
          if (req.method === "PATCH" || req.method === "DELETE") {
            const where = filters(u.searchParams, "t", args, table);
            let sql;
            if (req.method === "PATCH") {
              const cols = Object.keys(body);
              const set = cols.map((c) => (args.push(typeof body[c] === "object" && body[c] !== null ? JSON.stringify(body[c]) : body[c]), `${q(c)} = $${args.length}`));
              sql = `update public.${q(table)} t set ${set.join(", ")}${where.length ? " where " + where.join(" and ") : ""} returning to_jsonb(t.*) as j`;
            } else sql = `delete from public.${q(table)} t${where.length ? " where " + where.join(" and ") : ""} returning to_jsonb(t.*) as j`;
            return { rows: (await db.query(sql, args)).rows.map((r) => r.j), status: 200 };
          }
          throw new Error("unsupported method");
        });
        const extra = prefer.includes("count=exact") ? { "content-range": `0-${Math.max(out.rows.length - 1, 0)}/${out.rows.length}` } : {};
        if (req.method === "GET" || req.method === "HEAD") {
          if (wantObject) return out.rows.length ? send(res, 200, out.rows[0], extra) : send(res, 406, { code: "PGRST116", message: "The result contains 0 rows", details: "0 rows", hint: null });
          return send(res, 200, out.rows, extra);
        }
        if (prefer.includes("return=representation")) return send(res, out.status, wantObject ? out.rows[0] : out.rows, extra);
        return send(res, req.method === "POST" ? 201 : 204, undefined, extra);
      }
      send(res, 404, { message: "nope " + u.pathname });
    } catch (e) {
      const code = e.code === "42501" ? 403 : e.code === "PGRST202" ? 404 : 400;
      send(res, code, pgErr(e));
    }
  });
}).listen(PORT, "127.0.0.1", () => console.log("access-db on", PORT));
