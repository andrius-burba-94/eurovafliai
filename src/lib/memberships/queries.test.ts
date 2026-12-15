import { describe, expect, it, vi } from "vitest";

import { fakePb, type FakePb } from "../../../tests/unit/helpers/fake-pb";

vi.mock("server-only", () => ({}));

let fake: FakePb;
vi.mock("@/lib/pb/server", () => ({ createUserClient: () => fake.client }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ token: "t" }) }));

const { readLeagueDeals, readMemberDeals } = await import("./queries");

const LEAGUE = "league_1";

/**
 * A season of signings for one team: 150 swaps, 300 different players. One
 * filter naming them all is ten times past what PocketBase accepts, which is
 * how the Trades page broke in December 2026.
 */
function busySeason(moves = 150) {
  const id = (prefix: string, index: number) => `${prefix}${String(index).padStart(13, "0")}`;
  fake = fakePb({
    data: {
      transactions: Array.from({ length: moves }, (_, index) => ({
        id: id("tx", index),
        league: LEAGUE,
        type: "add",
        from_round: 4,
        members: ["a"],
        players_in: { a: [id("in", index)] },
        players_out: { a: [id("ou", index)] },
        date: `2026-10-${String(1 + (index % 28)).padStart(2, "0")} ${String(index % 24).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}:00.000Z`,
        created: `2026-10-01 00:00:${String(index % 60).padStart(2, "0")}.${String(index).padStart(3, "0")}Z`,
      })),
      players: Array.from({ length: moves }, (_, index) => [
        { id: id("in", index), name: `IN, PLAYER ${index}`, position: "G", club_code: "IST" },
        { id: id("ou", index), name: `OUT, PLAYER ${index}`, position: "F", club_code: "IST" },
      ]).flat(),
      player_game_stats: Array.from({ length: moves }, (_, index) => [
        { id: id("si", index), player: id("in", index), season: "E2026", round: 4, game_code: 1, fantasy_pts: 30, pir: 3, club_code: "IST" },
        { id: id("so", index), player: id("ou", index), season: "E2026", round: 4, game_code: 1, fantasy_pts: 10, pir: 1, club_code: "IST" },
      ]).flat(),
      round_lineups: [],
    },
  });
}

describe("readLeagueDeals", () => {
  it("scores every move of a league that has moved more players than one filter can name", async () => {
    busySeason();
    const { deals, players, ledger } = await readLeagueDeals(LEAGUE, "E2026");
    expect(Object.keys(players)).toHaveLength(300);
    expect(deals.flatMap((deal) => deal.sides.map((side) => side.deltaTenths))).toEqual(Array(150).fill(20));
    expect(ledger.a).toEqual({ netTenths: 150 * 20, deals: 150 });
  });
});

describe("readMemberDeals", () => {
  it("names and scores every move of a team that has moved more players than one filter can name", async () => {
    busySeason();
    const views = await readMemberDeals(LEAGUE, "a", "E2026", { a: "Ausys" });
    expect(views).toHaveLength(150);
    expect(views.every((view) => view.deltaTenths === 20)).toBe(true);
    expect(views.some((view) => view.sentence.includes("A player"))).toBe(false);
  });
});
