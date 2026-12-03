/**
 * "New on LinkedIn" (DECISIONS 03.12): a member whose LinkedIn link was added, or changed to a new
 * address, in the last 30 days, the same for everyone. The database keeps only the Israel-time day
 * (member_linkedin_dates(), 20261202180000); no day means the link is older than the recording.
 * Pure, so specs import it: the same rule as member_linkedin_new_count(), today included.
 */
export const NEW_DAYS = 30;

/** "2026-12-03": the Israel day of a moment. */
export const israelDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(d);

const DAY = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whole days from `day` to `today` (both "YYYY-MM-DD"): 0 today, 1 yesterday. */
export const daysSince = (day: string, today: string) => Math.round((utc(today) - utc(day)) / DAY);

/** New = added within the last 30 days, today included: added_on > today − 30. */
export function isNewLink(addedOn: string | null | undefined, today: string): boolean {
  if (!addedOn || !/^\d{4}-\d{2}-\d{2}$/.test(addedOn)) return false;
  const d = daysSince(addedOn, today);
  return d >= 0 && d < NEW_DAYS;
}
