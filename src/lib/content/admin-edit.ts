// Where someone who edits lecture material goes from an event's page, or null for everyone else.
// Pure, so the rule is testable on its own. Callers pass the server-side admin access
// (getAdminAccess, from the database): the decision is never made in the browser. Material is the
// material job's, founders' and the site owner's (DECISIONS 30.11). The admin page itself and RLS
// still check again; this only decides whether to show the way there.

type AccessLike = { material: boolean } | null | undefined;

export function contentEditPath(access: AccessLike, eventId: string | null | undefined): string | null {
  if (access?.material !== true || !eventId) return null;
  return `/admin/content/${eventId}`;
}
