import { describe, expect, it } from "vitest";
import { ADULT_MIN_AGE, matchingGames, type MatchableGame } from "./wizard";

const NOW = new Date("2026-12-12T10:00:00.000Z");

function game(patch: Partial<MatchableGame>): MatchableGame {
  return {
    id: "a-1",
    title: "ריצת בוקר",
    sport_id: "running",
    level: "beginner",
    status: "published",
    starts_at: "2026-12-13T06:00:00.000Z",
    city: "תל אביב",
    ...patch,
  };
}

describe("onboarding matches", () => {
  it("keeps the adult minimum at 16", () => {
    expect(ADULT_MIN_AGE).toBe(16);
  });

  it("returns open games in the same sport and city, and no people", () => {
    const games = [
      game({ id: "soon" }),
      game({ id: "other-sport", sport_id: "soccer", title: "כדורגל" }),
      game({ id: "other-city", city: "חיפה" }),
      game({ id: "past", starts_at: "2026-12-01T06:00:00.000Z" }),
      game({ id: "closed", status: "cancelled" }),
      game({ id: "neighborhood", city: "תל אביב - צפון" }),
    ];
    const found = matchingGames(games, ["running"], "תל אביב", NOW);
    expect(found.map((item) => item.id)).toEqual(["soon", "neighborhood"]);
    expect(found.every((item) => !("display_name" in item))).toBe(true);
  });

  it("stays empty when nothing in the area matches", () => {
    expect(matchingGames([game({})], ["running"], "קריית אונו", NOW)).toEqual([]);
    expect(matchingGames([game({})], [], "תל אביב", NOW)).toEqual([]);
  });
});
