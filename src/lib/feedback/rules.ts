// Meeting feedback (DECISIONS 03.12): the same 3 questions as the old Google Form. The database
// checks the same rules again (supabase/migrations/20261204120000_feedback_and_photos.sql).

export const SCORES = [1, 2, 3, 4, 5] as const;
export const NOTE_MAX = 2000;

/** A score from a form field, or null. */
export function parseScore(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

/** The error code the database raises (save_my_feedback) → the message key to show. */
export function feedbackErrorKey(message: string | undefined): "notOpen" | "tooLong" | "failed" {
  if (message?.includes("feedback_not_open")) return "notOpen";
  if (message?.includes("note_too_long")) return "tooLong";
  return "failed";
}
