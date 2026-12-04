/**
 * The Toolbox (DECISIONS 04.12): the shapes, the fixed lists and the pure checks. No server code
 * here, so the client list and the form can import it. The database checks everything again.
 */

export const TOOL_KINDS = ["skill", "agent", "plugin", "lesson"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];
export const TOOL_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type ToolLevel = (typeof TOOL_LEVELS)[number];
/** The topic chips, in order. A new topic is a migration (the table checks the list). */
export const TOOL_TOPICS = ["ui-ux", "code-review", "app-review", "writing", "studying", "research", "automation", "other"] as const;
export type ToolTopic = (typeof TOOL_TOPICS)[number];

export const LIMITS = { title: 80, why: 400, example: 600, install: 500, source: 300, baText: 300, note: 300 } as const;
/** Before / after screenshots (DECISIONS 04.12): jpeg, png or webp, 5 MB each (the bucket enforces it too). */
export const MAX_TOOL_IMAGE_BYTES = 5 * 1024 * 1024;
export const REPORT_KINDS = ["broken_link", "unsafe", "spam", "misleading"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
/** An item is "new" for this many days after it is added. */
export const NEW_DAYS = 14;

/** A row of public.tools as anyone reads it (no added_by). */
export type Tool = {
  id: string;
  slug: string;
  kind: ToolKind;
  topics: ToolTopic[];
  level: ToolLevel;
  title: string;
  why: string;
  example: string | null;
  install_text: string | null;
  source_url: string | null;
  /** The before / after: two image names in the `tool-images` bucket, or two short texts, or none. */
  before_path: string | null;
  after_path: string | null;
  before_text: string | null;
  after_text: string | null;
  gh_repo: string | null;
  gh_stars: number | null;
  gh_license: string | null;
  gh_pushed_at: string | null;
  added_by_name: string;
  status: "published" | "hidden";
  vote_count: number;
  created_at: string;
};

export const TOOL_COLUMNS =
  "id, slug, kind, topics, level, title, why, example, install_text, source_url, before_path, after_path, before_text, after_text, gh_repo, gh_stars, gh_license, gh_pushed_at, added_by_name, status, vote_count, created_at";

const IMAGE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const isImageName = (name: string) => IMAGE_NAME.test(name);
/** The public URL of a before / after image (the bucket is public). Empty if the name isn't one we issue. */
export function toolImageUrl(path: string | null): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!path || !base || !isImageName(path)) return "";
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/tool-images/${path}`;
}

/** A guide's text as numbered steps: one per paragraph (blank line), at most eight. */
export function guideSteps(text: string | null): string[] {
  return (text ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).slice(0, 8);
}
/** Minutes to read a guide (about 180 words a minute), at least one. */
export const readMinutes = (...texts: (string | null)[]) => Math.max(1, Math.ceil(texts.join(" ").split(/\s+/).filter(Boolean).length / 180));

export const isNewTool = (createdAt: string, now: number) => now - Date.parse(createdAt) < NEW_DAYS * 86_400_000;

/** http(s) links only; no spaces, quotes or angle brackets (what the table checks). */
export function isSafeUrl(value: string): boolean {
  return value.length <= LIMITS.source && /^https?:\/\/[^\s<>"']+$/.test(value);
}

const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9_.-]{1,39})\/([A-Za-z0-9_.-]{1,100})\/?$/;
/**
 * "https://github.com/owner/name" (a repo's front page, optionally with .git or a trailing slash) ->
 * "owner/name". Anything else (another host, a subpath, a lookalike) is null.
 */
export function parseGithubRepo(url: string): string | null {
  const m = GITHUB_REPO.exec(url.trim().replace(/\.git$/i, ""));
  if (!m) return null;
  const [, owner, name] = m;
  if (owner.startsWith(".") || name.startsWith(".") || name === "." || name === "..") return null;
  return `${owner}/${name}`;
}

export type GithubInfo = {
  repo: string;
  url: string;
  name: string;
  description: string | null;
  stars: number;
  license: string | null;
  pushedAt: string | null;
  archived: boolean;
};

/** The form's fields, as the RPCs take them. */
export type ToolFields = {
  p_kind: ToolKind;
  p_title: string;
  p_why: string;
  p_topics: ToolTopic[];
  p_level: ToolLevel;
  p_example: string | null;
  p_install: string | null;
  p_source_url: string | null;
  p_before_path: string | null;
  p_after_path: string | null;
  p_before_text: string | null;
  p_after_text: string | null;
  p_gh_repo: string | null;
  p_gh_stars: number | null;
  p_gh_license: string | null;
  p_gh_pushed_at: string | null;
};

export type FieldError = "errorKind" | "errorTitle" | "errorWhy" | "errorTopics" | "errorLevel" | "errorLong" | "errorLink" | "errorNeedSource" | "errorBeforeAfter";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** Reads and checks the form (the GitHub numbers are added by the caller, from its own fetch). */
export function readToolFields(fd: FormData): Omit<ToolFields, "p_gh_repo" | "p_gh_stars" | "p_gh_license" | "p_gh_pushed_at"> | FieldError {
  const kind = str(fd, "kind");
  const level = str(fd, "level");
  const title = str(fd, "title");
  const why = str(fd, "why");
  const example = str(fd, "example");
  const install = str(fd, "install");
  const source = str(fd, "source");
  const mode = str(fd, "ba_mode");
  const bPath = str(fd, "before_path");
  const aPath = str(fd, "after_path");
  const bText = str(fd, "before_text");
  const aText = str(fd, "after_text");
  const topics = [...new Set(fd.getAll("topics").filter((v): v is string => typeof v === "string"))];
  if (!(TOOL_KINDS as readonly string[]).includes(kind)) return "errorKind";
  if (title.length < 2 || title.length > LIMITS.title) return "errorTitle";
  if (why.length < 10 || why.length > LIMITS.why) return "errorWhy";
  if (topics.length < 1 || topics.length > 3 || !topics.every((t) => (TOOL_TOPICS as readonly string[]).includes(t))) return "errorTopics";
  if (!(TOOL_LEVELS as readonly string[]).includes(level)) return "errorLevel";
  if (example.length > LIMITS.example || install.length > LIMITS.install) return "errorLong";
  if (source && !isSafeUrl(source)) return "errorLink";
  if (kind !== "lesson" && !install && !source) return "errorNeedSource";
  // The before / after: two screenshots, or two short texts, or nothing (a guide has none).
  let ba = { p_before_path: null as string | null, p_after_path: null as string | null, p_before_text: null as string | null, p_after_text: null as string | null };
  if (kind !== "lesson" && mode === "images") {
    if (!isImageName(bPath) || !isImageName(aPath) || bPath === aPath) return "errorBeforeAfter";
    ba = { ...ba, p_before_path: bPath, p_after_path: aPath };
  } else if (kind !== "lesson" && mode === "text") {
    if (!bText || !aText || bText.length > LIMITS.baText || aText.length > LIMITS.baText) return "errorBeforeAfter";
    ba = { ...ba, p_before_text: bText, p_after_text: aText };
  }
  return {
    ...ba,
    p_kind: kind as ToolKind,
    p_title: title,
    p_why: why,
    p_topics: topics as ToolTopic[],
    p_level: level as ToolLevel,
    p_example: example || null,
    p_install: install || null,
    p_source_url: source || null,
  };
}
