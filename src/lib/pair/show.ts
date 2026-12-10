// The projection screen (/admin/pair/[eventId]/show, Yair 10.12): a published round's
// conversations, one slide each, shown on the projector in a loop. Pure: no I/O, safe on the client.

/** A new slide every 10 seconds, fading over half a second. */
export const SLIDE_MS = 10_000;
export const FADE_MS = 500;
/** Signed photo URLs live an hour (signPhotos), so a long show re-reads the page well before that. */
export const REFRESH_MS = 30 * 60_000;

export type ShowPerson = { id: string; name: string; photo: string | null; parts: string[] };
export type ShowSlide = { id: string; people: ShowPerson[] };

type Source = { full_name: string; photo_url: string | null; year: number | null; faculty: string | null; program: string | null };

/** Only a published round with conversations has anything to show (Yair: "only after I publish"). */
export function canShow<R extends { status: "draft" | "published"; groups: unknown[] }>(round: R | null): round is R {
  return Boolean(round && round.status === "published" && round.groups.length > 0);
}

/**
 * One slide per conversation, in the round's order; a trio is one slide of three. Each person gets
 * their name, signed photo and the "year · faculty · program" parts they filled in (only those).
 * Someone no longer active is left out; a conversation left with fewer than two people is dropped.
 */
export function showSlides(
  groups: { id: string; members: string[] }[],
  person: (id: string) => Source | null,
  photo: (storedUrl: string | null) => string | null,
  yearLabel: (n: number) => string,
): ShowSlide[] {
  return groups
    .map((g) => ({
      id: g.id,
      people: g.members.flatMap((id) => {
        const p = person(id);
        if (!p) return [];
        const parts = [p.year ? yearLabel(p.year) : null, p.faculty, p.program].filter((x): x is string => Boolean(x && x.trim()));
        return [{ id, name: p.full_name, photo: photo(p.photo_url), parts }];
      }),
    }))
    .filter((s) => s.people.length >= 2);
}

/** The slide `by` steps from `i`, looping both ways. */
export function stepSlide(i: number, by: number, count: number) {
  if (count <= 0) return 0;
  return (((i + by) % count) + count) % count;
}
