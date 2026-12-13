import { expect, test } from "@playwright/test";
import { cleanInterests, interestLabel, INTEREST_CATEGORIES, MAX_INTERESTS } from "../../src/lib/members/interests";

// Profile interests (Yair, 10.12): a fixed list, up to 5 per member.

test.describe("profile interests", () => {
  test.skip(({ isMobile }) => isMobile, "pure function: desktop project only");

  const all = INTEREST_CATEGORIES.flatMap((c) => c.items);

  test("the list: 8 categories of 10, unique keys the DB accepts, every label and emoji filled", () => {
    expect(INTEREST_CATEGORIES).toHaveLength(8);
    for (const c of INTEREST_CATEGORIES) expect(c.items, c.key).toHaveLength(10);
    expect(new Set(all.map((x) => x.key)).size).toBe(80);
    expect(new Set(all.map((x) => x.emoji)).size, "no emoji used twice").toBe(80);
    for (const x of all) {
      // Same rule as the profiles.interests check constraint.
      expect(x.key, x.key).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(x.he.trim() && x.en.trim() && x.emoji.trim(), x.key).toBeTruthy();
    }
  });

  test("saving keeps known keys only, no repeats, at most 5, in order", () => {
    expect(MAX_INTERESTS).toBe(5);
    expect(cleanInterests(["hiking", "nope", "hiking", 7, "ai"])).toEqual(["hiking", "ai"]);
    expect(cleanInterests(["ai", "coding", "chess", "coffee", "books", "yoga", "jazz"])).toEqual(["ai", "coding", "chess", "coffee", "books"]);
    expect(cleanInterests([])).toEqual([]);
  });

  test("labels follow the locale; a key off the list shows nothing", () => {
    expect(interestLabel("hiking", "he")).toEqual({ key: "hiking", label: "טיולים", emoji: "🏔️" });
    expect(interestLabel("hiking", "en")?.label).toBe("Hiking");
    expect(interestLabel("gone", "he")).toBeNull();
  });
});
