/**
 * League Stats, computed once and stored (`league_stats`), shared by the page
 * and the worker. Framework-free: every read takes the caller's client, so the
 * page reads with the viewer's token and the worker with the superuser's, and
 * both see the same rows (every input is readable by any signed-in user or by
 * any member of the league).
 */
import type PocketBase from "pocketbase";

import type { Position } from "@eurovafliai/core/engine";
import { leaguePosition, leagueSource, type LeagueSource } from "@eurovafliai/core/positions";
import { completedOnly, roundProgress } from "@/lib/fixtures/progress";
import { readStoredFixtures, scheduleRowsFrom } from "@/lib/fixtures/store";
import { lineupWeights, resolveLineups } from "@/lib/lineups/lineup";
import { readRecordedLineups } from "@/lib/lineups/store";
import { isUniqueViolation } from "@/lib/drafts/unique";

import { type Phase, PHASES } from "./csv";
import { leagueStats, type LeagueStats } from "./league-stats";
import { readLeaguePlayerRounds } from "./player-rounds";
import { seasonCode } from "./seasons";
import { snapshotRowsFrom, type RoundSnapshot } from "./standings";

export type StatsPlayer = { readonly name: string; readonly position: Position; readonly clubCode: string; readonly personCode?: string };

export type LeagueStatsPage = {
  readonly stats: LeagueStats;
  readonly players: Readonly<Record<string, StatsPlayer>>;
  /** The finished rounds' snapshots the stats were computed from. */
  readonly snapshots: readonly RoundSnapshot[];
  readonly clubNames: ReadonlyMap<string, string>;
};

type Pb = PocketBase;

function asPhase(raw: unknown): Phase {
  return PHASES.includes(raw as Phase) ? (raw as Phase) : "RS";
}

export async function readSnapshotsWith(pb: Pb, leagueId: string, season: string): Promise<RoundSnapshot[]> {
  const records = await pb.collection("standings_snapshots").getFullList<{ round: number; phase: string; table: unknown }>({
    filter: `league = '${leagueId}' && season = "${seasonCode(season)}"`,
    sort: "round",
    requestKey: null,
  });
  return records.map((record) => ({ round: record.round, phase: asPhase(record.phase), table: snapshotRowsFrom(record.table) }));
}

/**
 * Everything League Stats shows, read with `pb`: the snapshots, the league's
 * membership windows, this season's box scores, the recorded lineups, the
 * draft's picks and the pool's names.
 */
export async function computeLeagueStatsPage(pb: Pb, { leagueId, season, source }: { leagueId: string; season: string; source: LeagueSource }): Promise<LeagueStatsPage> {
  const basketNews = source === "basketnews";
  const code = seasonCode(season);

  // The picks wait only for the draft's id, and the round progress only for the snapshots.
  const snapshotsAndProgress = Promise.all([readSnapshotsWith(pb, leagueId, season), readStoredFixtures(pb, season).catch(() => [])]).then(([snapshots, fixtures]) => ({
    snapshots,
    progress: roundProgress({ fixtures: scheduleRowsFrom(fixtures), snapshotRounds: snapshots.map((snapshot) => snapshot.round), now: Date.now() }),
  }));
  const picksRead = pb
    .collection("drafts")
    .getFullList<{ id: string }>({ filter: `league = '${leagueId}'`, sort: "-created", fields: "id", requestKey: null })
    .then((drafts) =>
      drafts[0]
        ? pb.collection("picks").getFullList<{ overall_no: number; round: number; member: string; player: string }>({
            filter: `draft = '${drafts[0].id}'`,
            fields: "overall_no,round,member,player",
            requestKey: null,
          })
        : [],
    );
  const [{ snapshots, progress }, windows, lines, picks, pool, recorded] = await Promise.all([
    snapshotsAndProgress,
    pb.collection("roster_memberships").getFullList<{
      member: string;
      player: string;
      from_round?: number | null;
      to_round?: number | null;
      to_date?: string | null;
    }>({ filter: `league = '${leagueId}'`, fields: "member,player,from_round,to_round,to_date", requestKey: null }),
    readLeaguePlayerRounds(pb, { leagueId, season: code, basketNews }),
    picksRead,
    pb.collection("players").getFullList<{ id: string; name: string; position: Position; basketnews_position?: Position; fantasy_position?: Position; club_code: string; club_name?: string; person_code?: string }>({
      fields: "id,name,position,basketnews_position,fantasy_position,club_code,club_name,person_code",
      requestKey: null,
    }),
    readRecordedLineups(pb, leagueId, code),
  ]);
  const memberIds = [...new Set(windows.map((row) => row.member))];
  const lineups = resolveLineups({ recorded, rounds: [...new Set(lines.map((line) => line.round))], memberIds });
  const clubOf = new Map(pool.map((player) => [player.id, player.club_code]));
  const finished = completedOnly(snapshots, progress);

  const stats = leagueStats({
    snapshots: finished,
    lines: lines.map((line) => ({
      playerId: line.player,
      round: line.round,
      fantasyTenths: line.fantasy_pts,
      clubCode: line.club_code || clubOf.get(line.player),
    })),
    windows: windows.map((row) => ({ memberId: row.member, playerId: row.player, from_round: row.from_round, to_round: row.to_round, to_date: row.to_date })),
    weights: lineupWeights(lineups),
    lineups,
    picks: picks.map((pick) => ({ overallNo: pick.overall_no, round: pick.round, memberId: pick.member, playerId: pick.player })),
    positions: Object.fromEntries(pool.map((player) => [player.id, leaguePosition(player, source)])),
  });
  return {
    stats,
    snapshots: finished,
    clubNames: new Map(pool.flatMap((player) => (player.club_name ? [[player.club_code, player.club_name] as const] : []))),
    players: Object.fromEntries(
      pool.map((player) => [player.id, { name: player.name, position: leaguePosition(player, source), clubCode: player.club_code, personCode: player.person_code }]),
    ),
  };
}

/**
 * What the stats were computed from, as one comparable string: for each input
 * collection its row count and newest `updated`, and the league's scoring
 * source. Every write stamps `updated`, a deletion changes the count, so any
 * change to an input changes the basis. A pick or a rollback also writes its
 * draft, so `drafts` stands for the picks.
 */
export async function leagueStatsBasis(pb: Pb, leagueId: string, season: string, source: LeagueSource): Promise<string> {
  const code = seasonCode(season);
  const inputs: readonly [string, string][] = [
    ["player_game_stats", `season = "${code}"`],
    ["roster_memberships", `league = '${leagueId}'`],
    ["round_lineups", `league = '${leagueId}' && season = "${code}"`],
    ["drafts", `league = '${leagueId}'`],
    ["standings_snapshots", `league = '${leagueId}' && season = "${code}"`],
    ["fixtures", `season = "${code}"`],
    ["players", ""],
  ];
  const parts = await Promise.all(
    inputs.map(async ([collection, filter]) => {
      const page = await pb.collection(collection).getList<{ updated?: string }>(1, 1, { ...(filter ? { filter } : {}), sort: "-updated", fields: "updated", requestKey: null });
      return `${collection}:${page.totalItems}:${page.items[0]?.updated ?? ""}`;
    }),
  );
  return [`source:${source}`, ...parts].join("|");
}

type StoredPage = Omit<LeagueStatsPage, "clubNames"> & { readonly clubNames: readonly (readonly [string, string])[] };

function toStored(page: LeagueStatsPage): StoredPage {
  return { ...page, clubNames: [...page.clubNames.entries()] };
}

function fromStored(stored: StoredPage): LeagueStatsPage {
  return { ...stored, clubNames: new Map(stored.clubNames) };
}

export async function readStoredLeagueStats(pb: Pb, leagueId: string, season: string): Promise<{ basis: string; page: LeagueStatsPage } | null> {
  const [row] = await pb.collection("league_stats").getFullList<{ basis: string; page: StoredPage }>({
    filter: `league = '${leagueId}' && season = "${seasonCode(season)}"`,
    fields: "basis,page",
    requestKey: null,
  });
  return row ? { basis: row.basis, page: fromStored(row.page) } : null;
}

/**
 * The page's read: the stored stats when their basis is current, else the
 * live computation. The basis is read before the row, and the worker writes a
 * basis it read before computing, so a write that lands between the two only
 * makes the row look older than it is: a live computation, never stale stats.
 */
export async function leagueStatsFor(pb: Pb, input: { leagueId: string; season: string; source: LeagueSource }): Promise<LeagueStatsPage> {
  const [basis, stored] = await Promise.all([
    leagueStatsBasis(pb, input.leagueId, input.season, input.source),
    readStoredLeagueStats(pb, input.leagueId, input.season).catch(() => null),
  ]);
  if (stored && stored.basis === basis) return stored.page;
  return computeLeagueStatsPage(pb, input);
}

/**
 * The worker's half: compute and store when the inputs moved since the stored
 * row. One upsert per league; the unique index settles two passes racing.
 */
export async function refreshLeagueStats(pb: Pb, input: { leagueId: string; season: string; source: LeagueSource; now: Date }): Promise<"current" | "written"> {
  const code = seasonCode(input.season);
  const basis = await leagueStatsBasis(pb, input.leagueId, input.season, input.source);
  const [existing] = await pb.collection("league_stats").getFullList<{ id: string; basis: string }>({
    filter: `league = '${input.leagueId}' && season = "${code}"`,
    fields: "id,basis",
    requestKey: null,
  });
  if (existing?.basis === basis) return "current";
  const page = toStored(await computeLeagueStatsPage(pb, input));
  const body = { league: input.leagueId, season: code, basis, page, computed_at: input.now.toISOString().replace("T", " ") };
  if (existing) {
    await pb.collection("league_stats").update(existing.id, body, { requestKey: null });
    return "written";
  }
  try {
    await pb.collection("league_stats").create(body, { requestKey: null });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [raced] = await pb.collection("league_stats").getFullList<{ id: string }>({
      filter: `league = '${input.leagueId}' && season = "${code}"`,
      fields: "id",
      requestKey: null,
    });
    if (!raced) throw error;
    await pb.collection("league_stats").update(raced.id, body, { requestKey: null });
  }
  return "written";
}

/** The worker's pass: every league in season, each recomputed only when its basis moved. */
export async function refreshAllLeagueStats(pb: Pb, { season, now }: { season: string; now: Date }): Promise<{ written: number; current: number }> {
  const leagues = await pb.collection("leagues").getFullList<{ id: string; basketnews_team_id?: string; fantasy_league_id?: string }>({
    filter: "status = 'season'",
    fields: "id,basketnews_team_id,fantasy_league_id",
    requestKey: null,
  });
  let written = 0;
  for (const league of leagues) {
    const outcome = await refreshLeagueStats(pb, { leagueId: league.id, season, source: leagueSource(league), now });
    if (outcome === "written") written += 1;
  }
  return { written, current: leagues.length - written };
}
