import "server-only";

import type PocketBase from "pocketbase";

import { readStoredFixtures, type FixtureRecord } from "@/lib/fixtures/store";
import { readLineupWeights } from "@/lib/lineups/store";
import { readInSlices } from "@/lib/pb/in-slices";
import { createUserClient } from "@/lib/pb/server";
import { readStandingsSnapshots } from "@/lib/stats/queries";
import { bestNight, type RecapBestNight } from "@/lib/stats/recap";
import { snapshotRowsFrom } from "@/lib/stats/standings";

import { personCodeOf, type LivePlayer } from "./boxscore";
import { provisionalRanks, type ProvisionalRank, type ScoredGameLine } from "./rank";
import { inLiveWindow, liveCheckedAt, playerRoundOf, type PlayerRound } from "./status";
import { readLiveSnapshots, type LiveSnapshot } from "./store";

export type MatchdayData = {
  readonly season: string;
  readonly fetchedAt: string;
  readonly round: number;
  readonly fixtures: readonly FixtureRecord[];
  readonly snapshots: readonly LiveSnapshot[];
  readonly ranks: readonly ProvisionalRank[];
  readonly scoresByPlayer: Readonly<Record<string, number>>;
  /** The live box-score line, until the official one is recorded for that game. */
  readonly statsByPlayer: Readonly<Record<string, LivePlayer>>;
  readonly final: boolean;
  readonly hasScoringBasis: boolean;
  /** The round's best counted night so far, weighed by its owner's lineup like the ranks. */
  readonly bestNight: (RecapBestNight & { readonly name: string; readonly personCode: string }) | null;
};

type RoundScores = {
  readonly snapshots: readonly LiveSnapshot[];
  readonly finalLines: readonly ScoredGameLine[];
  readonly liveLines: readonly ScoredGameLine[];
  readonly scoresByPlayer: Readonly<Record<string, number>>;
  readonly statsByPlayer: Readonly<Record<string, LivePlayer>>;
  readonly players: ReadonlyMap<string, { readonly name: string; readonly personCode: string }>;
};

function chooseRound(fixtures: readonly FixtureRecord[], requested: number | null): number {
  const rounds = [...new Set(fixtures.map((game) => game.round))].sort((a, b) => a - b);
  if (requested !== null && rounds.includes(requested)) return requested;
  return fixtures.filter((game) => !game.played).sort((a, b) => a.round - b.round)[0]?.round ?? rounds.at(-1) ?? 1;
}

type NamedPlayer = { id: string; person_code: string; name: string };

/**
 * Only the players the round's box scores name, by person code: about 240 a
 * full round, read fifty at a time, where the whole pool is the slowest read
 * on the league pages that call this.
 */
async function readSnapshotPlayers(pb: Pick<PocketBase, "collection">, snapshots: readonly LiveSnapshot[]): Promise<NamedPlayer[]> {
  const codes = [...new Set(snapshots.flatMap((game) => game.players.map((player) => personCodeOf(player.personCode))))].filter((code) =>
    /^[A-Za-z0-9]+$/.test(code),
  );
  return readInSlices(codes, (slice) =>
    pb.collection("players").getFullList<NamedPlayer>({
      filter: slice.map((code) => `person_code = '${code}'`).join(" || "),
      fields: "id,person_code,name",
      requestKey: null,
    }),
  );
}

/** The best night can belong to a recorded game the live feed never covered, so its owner may not be among the box scores' players. */
async function readNamedPlayer(pb: Pick<PocketBase, "collection">, playerId: string) {
  const [player] = await pb.collection("players").getFullList<NamedPlayer>({
    filter: `id = '${playerId.replace(/[^A-Za-z0-9]/g, "")}'`,
    fields: "id,person_code,name",
    requestKey: null,
  });
  return player ? { name: player.name, personCode: player.person_code?.trim() ?? "" } : undefined;
}

/** A recorded box score replaces the live line for the same player and game. */
async function readRoundScores(pb: Pick<PocketBase, "collection">, season: string, round: number, basketNews = false): Promise<RoundScores> {
  const [{ snapshots, players }, finalRows] = await Promise.all([
    readLiveSnapshots(pb, season, round).then(async (snapshots) => ({ snapshots, players: await readSnapshotPlayers(pb, snapshots) })),
    pb.collection("player_game_stats").getFullList<{ player: string; game_code: number; fantasy_pts: number; basketnews_raw_pts?: number }>({
      filter: `season = '${season}' && round = ${round}`,
      fields: "player,game_code,fantasy_pts,basketnews_raw_pts",
      requestKey: null,
    }),
  ]);
  const byPerson = new Map(players.map((player) => [player.person_code?.trim(), player.id]));
  // BasketNews raw points are stored in hundredths; every other line is tenths.
  const finalLines: ScoredGameLine[] = finalRows.map((row) => ({
    playerId: row.player, gameCode: row.game_code,
    fantasyTenths: basketNews ? Math.round((row.basketnews_raw_pts ?? 0) / 10) : row.fantasy_pts,
  }));
  const finalKeys = new Set(finalLines.map((line) => `${line.playerId}|${line.gameCode}`));
  const statsByPlayer: Record<string, LivePlayer> = {};
  const liveLines: ScoredGameLine[] = snapshots.flatMap((game) => game.players.flatMap((player) => {
    const playerId = byPerson.get(personCodeOf(player.personCode));
    if (!playerId) return [];
    if (!finalKeys.has(`${playerId}|${game.game_code}`)) statsByPlayer[playerId] = player;
    return [{ playerId, gameCode: game.game_code, fantasyTenths: basketNews ? player.basketNewsTenths ?? 0 : player.fantasyTenths }];
  }));
  const scoresByPlayer: Record<string, number> = {};
  for (const line of [...finalLines, ...liveLines.filter((line) => !finalKeys.has(`${line.playerId}|${line.gameCode}`))]) {
    scoresByPlayer[line.playerId] = (scoresByPlayer[line.playerId] ?? 0) + line.fantasyTenths;
  }
  const byId = new Map(players.map((player) => [player.id, { name: player.name, personCode: player.person_code?.trim() ?? "" }]));
  return { snapshots, finalLines, liveLines, scoresByPlayer, statsByPlayer, players: byId };
}

export async function readMatchdayData(input: {
  leagueId: string;
  memberIds: readonly string[];
  season: string;
  requestedRound: number | null;
  token: string;
  basketNews?: boolean;
}): Promise<MatchdayData> {
  const pb = createUserClient(input.token);
  // Only the round's own reads wait for the fixtures that choose it.
  const roundReads = readStoredFixtures(pb, input.season).then(async (allFixtures) => {
    const round = chooseRound(allFixtures, input.requestedRound);
    const [scores, weights] = await Promise.all([
      readRoundScores(pb, input.season, round, input.basketNews),
      readLineupWeights(pb, input.leagueId, input.season, [round], input.memberIds),
    ]);
    return { allFixtures, round, scores, weights };
  });
  const [{ allFixtures, round, scores, weights }, memberships, standings] = await Promise.all([
    roundReads,
    pb.collection("roster_memberships").getFullList<{ member: string; player: string; from_round?: number | null; to_round?: number | null; to_date?: string | null }>({
      filter: `league = '${input.leagueId}'`,
      fields: "member,player,from_round,to_round,to_date",
      requestKey: null,
    }),
    readStandingsSnapshots(input.leagueId, input.season),
  ]);
  const fixtures = allFixtures.filter((game) => game.round === round).sort((a, b) => (a.utc_date ?? "").localeCompare(b.utc_date ?? ""));
  const { snapshots, finalLines, liveLines, scoresByPlayer, statsByPlayer } = scores;
  const previous = standings.filter((snapshot) => snapshot.round < round).at(-1);
  const baseTotals = Object.fromEntries((previous?.table ?? []).map((row) => [row.memberId, row.totalHundredths]));
  const finalSnapshot = standings.find((snapshot) => snapshot.round === round);
  const final = fixtures.length > 0 && fixtures.every((game) => game.played) && Boolean(finalSnapshot);
  const hasScoringBasis = Boolean(previous || final || finalLines.length || liveLines.length);
  const ranks = final
    ? snapshotRowsFrom(finalSnapshot!.table).sort((a, b) => b.totalHundredths - a.totalHundredths || a.memberId.localeCompare(b.memberId)).map((row, index) => ({ ...row, rank: index + 1 }))
    : provisionalRanks({ memberIds: input.memberIds, baseTotals, memberships, finalLines, liveLines, round, weights });
  const night = bestNight(
    memberships.map((row) => ({ ...row, memberId: row.member, playerId: row.player })),
    Object.entries(scoresByPlayer).map(([playerId, fantasyTenths]) => ({ playerId, round, fantasyTenths, pir: 0 })),
    round,
    weights,
  );
  const who = night && night.fantasyTenths > 0 ? scores.players.get(night.playerId) ?? (await readNamedPlayer(pb, night.playerId)) : undefined;
  return {
    season: input.season,
    fetchedAt: new Date().toISOString(),
    round,
    fixtures,
    snapshots,
    ranks,
    scoresByPlayer,
    statsByPlayer,
    final,
    hasScoringBasis,
    bestNight: night && night.fantasyTenths > 0 ? { ...night, name: who?.name ?? "", personCode: who?.personCode ?? "" } : null,
  };
}

export type LineupLive = {
  readonly byPlayer: Readonly<Record<string, PlayerRound>>;
  /** A game of the round has tipped off, finished or been recorded. */
  readonly underway: boolean;
  /** Every game of the round has a recorded result. */
  readonly final: boolean;
  /** Tip-off is within five minutes or a game is still inside its window. */
  readonly hasGameWindow: boolean;
  readonly hasPlayedGames: boolean;
  /** A game's live feed has stopped and its official box score is not in yet. */
  readonly hasFullTime: boolean;
  readonly checkedAt: readonly string[];
  readonly gameTimes: readonly string[];
};

/** The Live page's per-player numbers for one round, for the lineup court. */
export async function readLineupLive(input: {
  season: string;
  round: number;
  players: readonly { id: string; clubCode: string }[];
  token: string;
  basketNews?: boolean;
}): Promise<LineupLive> {
  const pb = createUserClient(input.token);
  const [allFixtures, scores] = await Promise.all([
    readStoredFixtures(pb, input.season),
    readRoundScores(pb, input.season, input.round, input.basketNews),
  ]);
  const fixtures = allFixtures.filter((game) => game.round === input.round);
  const now = Date.now();
  const snapshots = new Map(scores.snapshots.map((row) => [row.game_code, row]));
  const byPlayer = Object.fromEntries(input.players.map((player) => {
    const { tenths, state, tipOff } = playerRoundOf({ clubCode: player.clubCode, fixtures, snapshots, tenths: scores.scoresByPlayer[player.id] ?? null, now });
    return [player.id, { tenths, state, tipOff }];
  }));
  const gameTimes = fixtures.map((game) => game.utc_date ?? "");
  return {
    byPlayer,
    underway: fixtures.some((game) => game.played || snapshots.has(game.game_code)),
    final: fixtures.length > 0 && fixtures.every((game) => game.played),
    hasGameWindow: gameTimes.some((stamp) => inLiveWindow(stamp, now)),
    hasPlayedGames: fixtures.some((game) => game.played),
    hasFullTime: fixtures.some((game) => !game.played && snapshots.get(game.game_code)?.live === false),
    checkedAt: liveCheckedAt(scores.snapshots, fixtures),
    gameTimes,
  };
}
