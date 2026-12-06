/**
 * Projects in the shared area (DECISIONS 06.12): the shapes, the limits and the pure form checks. No server
 * code here, so the client form can import it. The database checks everything again.
 */

export const PROJECT_LIMITS = { title: 80, tagline: 140, description: 2000, tool: 30, tools: 8, link: 300, builders: 5 } as const;
/** Cover picture: jpeg, png or webp, 3 MB (the private bucket enforces it too). */
export const MAX_COVER_BYTES = 3 * 1024 * 1024;
export const COVER_BUCKET = "project-covers";
/** A project is "new" for this many days. */
export const NEW_DAYS = 14;

export type ProjectBuilder = { id: string; full_name: string; photo_url: string | null };

/** One row of project_cards(): members only; builders are id, name and photo path (never an email). */
export type Project = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string | null;
  cover_path: string | null;
  tools: string[];
  live_url: string | null;
  github_url: string | null;
  status: "published" | "hidden";
  vote_count: number;
  created_at: string;
  updated_at: string;
  builders: ProjectBuilder[];
  i_voted: boolean;
  i_builder: boolean;
  open_reports: number;
};

const COVER_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
export const isCoverName = (name: string) => COVER_NAME.test(name);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

export const isNewProject = (createdAt: string, now: number) => now - new Date(createdAt).getTime() < NEW_DAYS * 864e5;

const isLink = (v: string) => v.length <= PROJECT_LIMITS.link && /^https?:\/\/[^\s<>"']+$/.test(v);
const isGithub = (v: string) => v.length <= 200 && /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]{1,100}(\/[A-Za-z0-9_.-]{1,100})?\/?$/.test(v);

export type ProjectFields = {
  p_title: string;
  p_tagline: string;
  p_description: string | null;
  p_tools: string[];
  p_live_url: string | null;
  p_github_url: string | null;
  p_cover_path: string | null;
  p_builders: string[];
};
export type FieldError = "errorTitle" | "errorTagline" | "errorDescription" | "errorTools" | "errorLive" | "errorGithub" | "errorCover" | "errorBuilders";

const str = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string).trim() : "");

/** Reads the add / edit form. Everything is re-checked; nothing here trusts the browser. */
export function readProjectFields(fd: FormData): ProjectFields | FieldError {
  const title = str(fd, "title");
  const tagline = str(fd, "tagline");
  const description = str(fd, "description");
  const live = str(fd, "live_url");
  const github = str(fd, "github_url");
  const cover = str(fd, "cover_path");
  const tools = [...new Set(str(fd, "tools").split(/[,\n،]/).map((x) => x.trim()).filter(Boolean))];
  const builders = [...new Set(fd.getAll("builders").filter((v): v is string => typeof v === "string"))];
  if (title.length < 2 || title.length > PROJECT_LIMITS.title) return "errorTitle";
  if (tagline.length < 10 || tagline.length > PROJECT_LIMITS.tagline) return "errorTagline";
  if (description.length > PROJECT_LIMITS.description) return "errorDescription";
  if (tools.length > PROJECT_LIMITS.tools || tools.some((x) => x.length > PROJECT_LIMITS.tool)) return "errorTools";
  if (live && !isLink(live)) return "errorLive";
  if (github && !isGithub(github)) return "errorGithub";
  if (cover && !isCoverName(cover)) return "errorCover";
  if (builders.length > PROJECT_LIMITS.builders || !builders.every(isUuid)) return "errorBuilders";
  return {
    p_title: title,
    p_tagline: tagline,
    p_description: description || null,
    p_tools: tools,
    p_live_url: live || null,
    p_github_url: github || null,
    p_cover_path: cover || null,
    p_builders: builders,
  };
}
