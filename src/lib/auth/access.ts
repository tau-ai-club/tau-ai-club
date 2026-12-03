/**
 * What someone may see in admin (DECISIONS 30.11, the top rows), as my_admin_access() returns it:
 *   full      a founder or the site owner: everything;
 *   material  lecture material (summaries, files, HTML lessons): the material job, or full;
 *   pair      pAIr: the pAIr job, or full;
 *   attendance  the attendance screens (Luma uploads before and after a session): the attendance job,
 *             or full (DECISIONS 02.12);
 *   photos    the meeting photos screen (upload up to 10 photos and set the Drive link per meeting): the
 *             photos job, or full (DECISIONS 03.12);
 *   founder   on the founders' board (can edit it); board: may open it (founders, and the owner read-only).
 * members.role = 'admin' alone grants nothing. Pure, so it's testable; RLS checks every query again.
 */
export type AdminAccess = { full: boolean; material: boolean; pair: boolean; attendance: boolean; photos: boolean; founder: boolean; board: boolean };
export type AdminArea = "full" | "material" | "pair" | "attendance" | "photos" | "any";
export const NO_ACCESS: AdminAccess = { full: false, material: false, pair: false, attendance: false, photos: false, founder: false, board: false };

export function allows(access: AdminAccess, area: AdminArea): boolean {
  if (area === "any") return access.full || access.material || access.pair || access.attendance || access.photos;
  return access[area];
}
