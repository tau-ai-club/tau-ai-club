/**
 * What someone may see in admin (DECISIONS 30.11, the top rows), as my_admin_access() returns it:
 *   full      a founder or the site owner: everything;
 *   material  lecture material (summaries, files, HTML lessons): the material job, or full;
 *   pair      pAIr: the pAIr job, or full;
 *   founder   on the founders' board (can edit it); board: may open it (founders, and the owner read-only).
 * members.role = 'admin' alone grants nothing. Pure, so it's testable; RLS checks every query again.
 */
export type AdminAccess = { full: boolean; material: boolean; pair: boolean; founder: boolean; board: boolean };
export type AdminArea = "full" | "material" | "pair" | "any";
export const NO_ACCESS: AdminAccess = { full: false, material: false, pair: false, founder: false, board: false };

export function allows(access: AdminAccess, area: AdminArea): boolean {
  if (area === "any") return access.full || access.material || access.pair;
  return access[area];
}
