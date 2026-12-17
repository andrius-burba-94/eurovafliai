/// <reference path="../pb_data/types.d.ts" />

// League Stats, stored (December 2026) — one row per (league, season): the
// season's computed stats page, as `readLeagueStats` would build it, written
// by the worker.
//
// Computing it costs every box score of the season (five pages of a thousand
// by round 18) and about a third of a second of CPU, on every visit to Stats
// and to every team page. The worker computes it when its inputs change and
// stores it with `basis`: each input collection's row count and newest
// `updated`, plus the league's scoring source. A page serves the row only
// when the basis it reads now is the same; otherwise it computes live, as
// before. A stale row is never shown, it is only not used.
//
// Readable by the league's members, the same rule as `standings_snapshots`:
// it is built from rows only they can read. Written by the superuser only.
// unique(league, season) is the backstop for two passes racing; a pass is an
// upsert of one row, so a pass that dies leaves the old row, which a page
// then declines because its basis is old.
//
// Rollback: drop the collection. It is derived; pages compute live without it.

const members =
  "@collection.league_members:mine.league ?= league && @collection.league_members:mine.user ?= @request.auth.id";

migrate(
  (app) => {
    const leagues = app.findCollectionByNameOrId("leagues");
    const stats = new Collection({
      type: "base",
      name: "league_stats",
      listRule: members,
      viewRule: members,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "league", type: "relation", required: true, maxSelect: 1, collectionId: leagues.id, cascadeDelete: true },
        { name: "season", type: "text", required: true, max: 12 },
        { name: "basis", type: "text", required: true, max: 2000 },
        { name: "page", type: "json", required: true, maxSize: 4000000 },
        { name: "computed_at", type: "date", required: true },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ],
      indexes: ["CREATE UNIQUE INDEX `idx_league_stats_key` ON `league_stats` (`league`, `season`)"],
    });
    app.save(stats);
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId("league_stats"));
  },
);
