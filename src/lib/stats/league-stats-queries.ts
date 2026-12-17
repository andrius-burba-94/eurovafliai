import "server-only";

import { getSession } from "@/lib/auth/session";
import type { LeagueSource } from "@eurovafliai/core/positions";
import { createUserClient } from "@/lib/pb/server";

import { leagueStatsFor, type LeagueStatsPage } from "./league-stats-store";

export type { LeagueStatsPage, StatsPlayer } from "./league-stats-store";

/**
 * Everything League Stats needs, read with the viewer's token so the
 * collections' own rules scope it. Served from the worker's stored row while
 * its inputs are unchanged, computed live otherwise (`leagueStatsFor`).
 */
export async function readLeagueStats(leagueId: string, season: string, source: LeagueSource = "euroleague"): Promise<LeagueStatsPage | null> {
  const session = await getSession();
  if (!session) return null;
  return leagueStatsFor(createUserClient(session.token), { leagueId, season, source });
}
