import "server-only";
import { parseGithubRepo, type GithubInfo } from "./types";

/**
 * The Toolbox's GitHub auto-fill (DECISIONS 04.12): a member pastes a github.com repo link and
 * the site fills in name, description, stars, licence and last update from GitHub's public API.
 *
 * Runs on the server only, and is built so a member can't aim it anywhere else (SSRF):
 *   - the link must be exactly https://github.com/<owner>/<name> (parseGithubRepo); the request URL
 *     is built here from the two checked parts, always to https://api.github.com/repos/;
 *   - redirects are never followed by fetch; a renamed repo's one redirect is followed by hand,
 *     and only when it points at https://api.github.com/repositories/<id>;
 *   - a 5 second timeout, and a size cap on the answer;
 *   - rate limits (HTTP 403 / 429 with no calls left) come back as "rate_limited", so the form can
 *     say "GitHub is busy, fill it in by hand". Answers are cached for 10 minutes per repo, and
 *     the caller limits how often a member may ask.
 * No GitHub token is used: anonymous calls are limited to 60 an hour per server address, which the
 * cache and the per-member limit keep well under for a club this size.
 */

export type GithubResult =
  | { ok: true; info: GithubInfo }
  | { ok: false; reason: "invalid" | "not_found" | "rate_limited" | "unavailable" };

const TIMEOUT_MS = 5000;
const MAX_BYTES = 400_000;
const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; result: GithubResult }>();

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || null : null;

async function get(url: string, hop = 0): Promise<Response> {
  const res = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "tau-ai-club-site", "X-GitHub-Api-Version": "2022-11-28" },
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status >= 300 && res.status < 400 && hop === 0) {
    const to = res.headers.get("location") ?? "";
    if (/^https:\/\/api\.github\.com\/repositories\/\d{1,15}$/.test(to)) return get(to, 1);
  }
  return res;
}

export async function fetchGithubRepo(url: string, now = Date.now()): Promise<GithubResult> {
  const repo = parseGithubRepo(url);
  if (!repo) return { ok: false, reason: "invalid" };
  const hit = cache.get(repo.toLowerCase());
  if (hit && now - hit.at < CACHE_MS) return hit.result;
  const result = await lookup(repo);
  // Only real answers are cached; a timeout or rate limit is tried again next time.
  if (result.ok || result.reason === "not_found") {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(repo.toLowerCase(), { at: now, result });
  }
  return result;
}

async function lookup(repo: string): Promise<GithubResult> {
  const [owner, name] = repo.split("/");
  try {
    const res = await get(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
    if (res.status === 404 || res.status === 451) return { ok: false, reason: "not_found" };
    if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) return { ok: false, reason: "rate_limited" };
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) return { ok: false, reason: "unavailable" };
    const text = await res.text();
    if (text.length > MAX_BYTES) return { ok: false, reason: "unavailable" };
    const d = JSON.parse(text) as Record<string, unknown>;
    if (d.private === true || typeof d.stargazers_count !== "number" || !Number.isFinite(d.stargazers_count)) return { ok: false, reason: "unavailable" };
    const full = typeof d.full_name === "string" && parseGithubRepo(`https://github.com/${d.full_name}`) ? d.full_name : repo;
    const spdx = (d.license as { spdx_id?: unknown } | null)?.spdx_id;
    const licence = clean(spdx, 40);
    const pushed = typeof d.pushed_at === "string" && !Number.isNaN(Date.parse(d.pushed_at)) ? new Date(d.pushed_at).toISOString() : null;
    return {
      ok: true,
      info: {
        repo: full,
        url: `https://github.com/${full}`,
        name: clean(d.name, 80) ?? name,
        description: clean(d.description, 400),
        stars: Math.max(0, Math.floor(d.stargazers_count)),
        license: licence && licence !== "NOASSERTION" ? licence : null,
        pushedAt: pushed,
        archived: d.archived === true,
      },
    };
  } catch {
    // Timeout, network, bad JSON: say so, don't guess.
    return { ok: false, reason: "unavailable" };
  }
}

/** A member may look up this many repos per ten minutes (per server instance). */
const asks = new Map<string, number[]>();
export function mayAsk(memberKey: string, now = Date.now()): boolean {
  const recent = (asks.get(memberKey) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 20) {
    asks.set(memberKey, recent);
    return false;
  }
  recent.push(now);
  asks.set(memberKey, recent);
  if (asks.size > 2000) asks.delete(asks.keys().next().value as string);
  return true;
}
