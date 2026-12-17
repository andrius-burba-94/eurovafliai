import { describe, expect, it } from "vitest";

import { fakePb } from "../../../tests/unit/helpers/fake-pb";

import { leagueStatsBasis, leagueStatsFor, refreshAllLeagueStats, refreshLeagueStats } from "./league-stats-store";

const LEAGUE = "league_1";
const T = (minute: number) => `2026-12-17 20:${String(minute).padStart(2, "0")}:00.000Z`;

/** Round 1 finished and snapshotted: two teams, one player each, one game. */
function league() {
  return fakePb({
    data: {
      leagues: [{ id: LEAGUE, status: "season", updated: T(0) }],
      player_game_stats: [
        { id: "s1", player: "pa", season: "E2026", round: 1, game_code: 1, fantasy_pts: 120, pir: 12, club_code: "IST", updated: T(1) },
        { id: "s2", player: "pb", season: "E2026", round: 1, game_code: 1, fantasy_pts: 80, pir: 8, club_code: "RED", updated: T(1) },
      ],
      roster_memberships: [
        { id: "m1", league: LEAGUE, member: "a", player: "pa", from_round: 1, updated: T(2) },
        { id: "m2", league: LEAGUE, member: "b", player: "pb", from_round: 1, updated: T(2) },
      ],
      round_lineups: [],
      drafts: [{ id: "d1", league: LEAGUE, created: T(0), updated: T(0) }],
      picks: [
        { id: "k1", draft: "d1", overall_no: 1, round: 1, member: "a", player: "pa" },
        { id: "k2", draft: "d1", overall_no: 2, round: 1, member: "b", player: "pb" },
      ],
      standings_snapshots: [{
        id: "ss1", league: LEAGUE, season: "E2026", round: 1, phase: "RS", updated: T(3),
        table: [{ memberId: "a", totalHundredths: 1200, roundHundredths: 1200 }, { memberId: "b", totalHundredths: 800, roundHundredths: 800 }],
      }],
      fixtures: [{ id: "f1", season: "E2026", round: 1, game_code: 1, local_club: "IST", road_club: "RED", played: true, phase: "RS", utc_date: "2026-10-01T18:00:00Z", updated: T(1) }],
      players: [
        { id: "pa", name: "ALPHA, ANN", position: "G", club_code: "IST", club_name: "Istanbul", updated: T(0) },
        { id: "pb", name: "BETA, BEN", position: "C", club_code: "RED", club_name: "Belgrade", updated: T(0) },
      ],
      league_stats: [],
    },
  });
}

const input = { leagueId: LEAGUE, season: "E2026", source: "euroleague" as const };

describe("leagueStatsBasis", () => {
  it("moves when an input is written, and only then", async () => {
    const pb = league();
    const before = await leagueStatsBasis(pb.client, LEAGUE, "E2026", "euroleague");
    expect(await leagueStatsBasis(pb.client, LEAGUE, "E2026", "euroleague")).toBe(before);
    await pb.client.collection("player_game_stats").create({ player: "pa", season: "E2026", round: 2, game_code: 2, fantasy_pts: 50, pir: 5, club_code: "IST", updated: T(9) });
    expect(await leagueStatsBasis(pb.client, LEAGUE, "E2026", "euroleague")).not.toBe(before);
  });

  it("moves with the league's scoring source", async () => {
    const pb = league();
    expect(await leagueStatsBasis(pb.client, LEAGUE, "E2026", "euroleague")).not.toBe(await leagueStatsBasis(pb.client, LEAGUE, "E2026", "basketnews"));
  });
});

describe("refreshLeagueStats", () => {
  it("writes once, then leaves a current row alone until an input moves", async () => {
    const pb = league();
    const now = new Date("2026-12-17T21:00:00Z");
    expect(await refreshLeagueStats(pb.client, { ...input, now })).toBe("written");
    expect(await refreshLeagueStats(pb.client, { ...input, now })).toBe("current");
    await pb.client.collection("roster_memberships").update("m2", { to_round: 1, updated: T(30) });
    expect(await refreshLeagueStats(pb.client, { ...input, now })).toBe("written");
    expect(pb.rows("league_stats")).toHaveLength(1);
  });

  it("refreshes every league in season", async () => {
    const pb = league();
    expect(await refreshAllLeagueStats(pb.client, { season: "E2026", now: new Date() })).toEqual({ written: 1, current: 0 });
    expect(await refreshAllLeagueStats(pb.client, { season: "E2026", now: new Date() })).toEqual({ written: 0, current: 1 });
  });
});

describe("leagueStatsFor", () => {
  it("serves the stored page while its basis is current, club names included", async () => {
    const pb = league();
    await refreshLeagueStats(pb.client, { ...input, now: new Date() });
    const row = pb.rows("league_stats")[0]!;
    // A marker only the stored copy carries: proof the page did not compute.
    const page = row.page as { players: Record<string, { name: string }> };
    page.players.pa!.name = "STORED COPY";
    const served = await leagueStatsFor(pb.client, input);
    expect(served.players.pa?.name).toBe("STORED COPY");
    expect(served.clubNames.get("IST")).toBe("Istanbul");
    expect(served.stats.rounds).toEqual([1]);
  });

  it("computes live when an input moved after the row was written", async () => {
    const pb = league();
    await refreshLeagueStats(pb.client, { ...input, now: new Date() });
    const page = pb.rows("league_stats")[0]!.page as { players: Record<string, { name: string }> };
    page.players.pa!.name = "STORED COPY";
    await pb.client.collection("players").update("pa", { name: "ALPHA, ANNA", updated: T(40) });
    const served = await leagueStatsFor(pb.client, input);
    expect(served.players.pa?.name).toBe("ALPHA, ANNA");
  });

  it("computes live when nothing is stored", async () => {
    const served = await leagueStatsFor(league().client, input);
    expect(served.stats.rounds).toEqual([1]);
    expect(served.players.pb?.position).toBe("C");
  });
});
