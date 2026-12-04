/**
 * "What's new" (DECISIONS 03.12), the pure part: the shape of an entry, the site pages an entry
 * may link to, and the tile icon, which comes from the link (so the form has no icon field).
 * Imported by the popup, the archive, the admin form and the specs.
 */
export type SiteUpdate = {
  id: string;
  title_he: string;
  title_en: string | null;
  line_he: string;
  line_en: string | null;
  button_he: string;
  button_en: string | null;
  link: string;
  published_at: string;
};

export const TITLE_MAX = 40;
export const LINE_MAX = 120;
export const BUTTON_MAX = 24;

/** The pages an entry can point to (a path of this site, never another site). Label per language. */
export const UPDATE_PAGES: { path: string; he: string; en: string }[] = [
  { path: "/members/linkedin", he: "להתחבר בלינקדאין", en: "Connect on LinkedIn" },
  { path: "/members", he: "חברים", en: "Members" },
  { path: "/me", he: "האזור האישי", en: "Personal area" },
  { path: "/toolbox", he: "ארגז הכלים", en: "Toolbox" },
  { path: "/learn", he: "מפגשים", en: "Meetups" },
  { path: "/lectures", he: "הרצאות", en: "Lectures" },
  { path: "/workshops", he: "סדנאות", en: "Workshops" },
  { path: "/initiatives", he: "יוזמות", en: "Initiatives" },
  { path: "/initiatives/new", he: "יוזמה חדשה", en: "New initiative" },
  { path: "/profile", he: "הפרופיל שלי", en: "My profile" },
  { path: "/welcome", he: "ברוכים הבאים", en: "Welcome" },
];

export type UpdateIcon = "people" | "linkedin" | "play" | "sparkle";

/** pAIr (the meeting game) lives under the admin pages until it moves; the icon follows the link. */
export function iconFor(link: string): UpdateIcon {
  if (link.startsWith("/members/linkedin")) return "linkedin";
  if (link.startsWith("/learn") || link.startsWith("/lectures") || link.startsWith("/workshops")) return "play";
  if (link.startsWith("/members") || link.startsWith("/initiatives") || link.includes("pair")) return "people";
  return "sparkle";
}

/** A path of this site, as the database checks it (admin_save_update): no host, no `//`. */
export function isSitePath(link: string): boolean {
  return link.length <= 200 && /^\/[A-Za-z0-9/_-]*$/.test(link) && !link.includes("//");
}
