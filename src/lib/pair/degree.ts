// "Same degree" for pAIr (Yair, 29.11): exactly the same program and the same year. People of the
// same degree already know each other, so pAIr counts them as having met and doesn't pair them.
//   * Electrical Engineering year 1 vs Electrical Engineering year 2: different (they get paired).
//   * Computer Science vs "Computer Science and Math" (double major): different.
//   * The same double major in the same year: the same degree.
//   * A missing program or year: never the same degree.
// The program is free text in the profile, so spacing, quote marks (״ ׳ " ') and letter case are
// ignored; anything else that differs makes it a different degree.

export type DegreeFields = { program?: string | null; year?: number | null };

export function degreeKey(p: DegreeFields | null | undefined): string | null {
  if (!p || !p.year) return null;
  const program = (p.program ?? "")
    .normalize("NFKC")
    .replace(/["'`״׳]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return program ? `${program}#${p.year}` : null;
}

/** A sameDegree(a, b) for these people, by id. */
export function sameDegreeOf(people: Map<string, DegreeFields>) {
  const keys = new Map<string, string | null>();
  for (const [id, p] of people) keys.set(id, degreeKey(p));
  return (a: string, b: string) => {
    const ka = keys.get(a);
    return Boolean(ka) && ka === keys.get(b);
  };
}
