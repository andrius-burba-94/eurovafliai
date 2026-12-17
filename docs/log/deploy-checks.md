# Post-deploy checks

What was checked on the box after each deploy, moved out of `docs/STATUS.md`.
The rule these record: a `done` in STATUS.md was checked *after* its deploy by
more than an HTTP 200. See [README.md](README.md).


Everything below marked `done` was checked *after* its deploy by more than an
HTTP 200 — the classes the slice added were grepped out of the stylesheet the
box actually serves, and realtime was re-verified through the `/pb/` proxy
(`PB_CONNECT` on the first frame, stream held open, unbuffered), because that
is the thing a deploy breaks silently. Do the same after yours.

3.4a was checked that way: `color-mix(in oklab,var(--color-pos-g)`,
`border-live\/80`, `resize-y`, `max-w-prose` and the global
`prefers-reduced-motion` transition guard are all in the stylesheet the box
serves, `/leagues/<id>/sheet` redirects to login rather than 404ing, and
`PB_CONNECT` still arrives through the proxy.

**3.5 was checked the same way, and it is the first slice since 1.5 to ship a
migration** — so the deploy log is the interesting half. It reads
`Migrations changed — restarting eurovafliai-pb to apply them`, which is the
branch of `deploy.sh` that every slice since 2.4 has skipped, followed by both
PM2 apps reloading, `worker is online (pid 1916116)` and
`Deployed c3588989…` matching `main`. The migration really applied:
`/pb/api/collections/chat_messages/records` answers **200 with an empty list**
rather than 404 — and 200-with-nothing is the *correct* answer for a non-null
list rule, because an unauthenticated request matches no records rather than
being refused. (The rule itself is proved with real data by `pb:verify` in CI,
not by this check; production has no messages yet, so this only proves the
collection exists.) `chat-system`, `color:var(--color-rail)`, `line-clamp` and
`break-words` are all in the stylesheet the box serves, alongside 3.4b's
`slot-transit`. Realtime through the `/pb/` proxy: `PB_CONNECT` on the **first
frame at 0.07s**, stream held open the full 12 seconds and closed by the
client — which matters more than usual for this slice, since 3.5's worst bug
was a *second* realtime client making the first one hang.

**The code-health pass (#71, #72) and everything merged with it was checked on
2026-09-08 after the `dbf619f` deploy**, and this entry is the shape to copy
when nothing new is user-facing. There was no migration, so the log correctly
reads `No migration changes — leaving eurovafliai-pb alone`; both PM2 apps
reloaded and `worker is online`. The checks that matter for a pass like this
are the ones that prove it did not quietly break a seam:

- **The box is on the commit.** `git rev-parse HEAD` on the VPS equals local
  `main` — `dbf619f`. Worth doing explicitly, because `deploy.sh` rewrites
  itself mid-run (issue #34) and a half-applied deploy is the failure that looks
  most like success.
- **Every gated route still gates.** `/players`, `/players/mapping` and
  `/stats/import` all answer 307 to `/login?error=unauthorized`; `/login`
  answers 200. A refactor that touched server actions and env access is exactly
  the kind that turns a redirect into a 500.
- **Realtime survived.** `PB_CONNECT` on the first frame through the `/pb/`
  proxy, stream held the full 12 seconds and closed by the client.
- **The worker's stats fetcher came back.** `stats fetch on · E2026 · every
  15min` appears immediately after the reload, and the log is now structured
  JSON — that reformatting is itself a thing to check, since a log line is how
  the fetcher is observed at all. No `stats pass failed` lines.
- **PM2 restart counts are shared history, not a symptom.** `eurovafliai-web`
  and `eurovafliai-worker` both read 46 restarts, which is the count across
  every deploy this box has had, not evidence of a crash loop. Compare the
  number between two checks rather than reading it once and worrying.

Nothing else was expected to move: the pass added no CSS utilities and no
collections, so there was nothing new to grep out of the served stylesheet.

**4.1 and 4.3 were checked that way too, and 4.1 is the second migration
slice since 1.5** — so the deploy log is again the interesting half. It reads
`Migrations changed — restarting eurovafliai-pb to apply them`, and the
migration really applied: `/pb/api/collections/player_game_stats/records` and
`/pb/api/collections/stat_imports/records` both answer **200 with an empty
list**, while `/pb/api/collections/not_a_collection/records` answers 404 —
that contrast is the proof, since 200-with-nothing is the correct answer for a
signed-in-only list rule when nobody is signed in. `/stats/import` answers 307
to `/login?error=unauthorized` rather than 404ing. Realtime through the `/pb/`
proxy: `PB_CONNECT` on the **first frame**, stream held open the full 12
seconds and closed by the client.

**4.3's own check is the one worth copying**, because a working fetcher is
*silent* and silence proves nothing by itself. Three facts together do: the
worker logs `stats fetch on · E2026 · every 15min` immediately after the
deploy; **zero** `stats pass failed` lines since; and, from the box itself,
the feed answers the schedule request **200 in 0.6s** and reports **0 played
E2026 games**. So the fetcher is quiet because there is nothing to fetch
until 24 September, not because it cannot reach anything. 4.1 and 4.3 added
no new CSS utilities, so there was nothing new to grep out of the served
stylesheet — noted so the omission does not read as a skipped step.

**3.4b was checked the same way**, and the check is worth reading as a
template. `slot-transit` is in the stylesheet the box serves *with its
declaration intact* — `border-top:2px dashed var(--color-ink)` — which is the
assertion that matters for this slice, because a state language reduced to a
class name that emits no CSS still looks plausible in a screenshot.
`touch-action:none` is there too, and `slot-standing` and `slot-correction`
are still beside it. `/leagues/<id>/sheet` answers 307 to
`/login?error=unauthorized` rather than 404ing. Realtime through the `/pb/`
proxy: `PB_CONNECT` on the **first frame at 0.09s** and the stream held open
for a full 12 seconds, closed by the client's own timeout rather than by the
server — which is the pair of facts that proves `proxy_buffering off`
survived, since a buffered stream delivers nothing until it flushes. And the
deploy log shows what a whole deploy looks like when it works: `lockfile
unchanged — skipping npm ci`, a clean `next build`, `No migration changes —
leaving eurovafliai-pb alone`, both PM2 apps reloaded, `worker is online (pid
1894028)`, and `Deployed 193cd8a…` matching `main`. That worker-liveness line
is [#34](https://github.com/andrius-burba-94/eurovafliai/issues/34)'s check
finally running on a deploy of its own.

**Phase 3 is four slices in**: the board (3.1), the radar (3.2), the pool
(3.3, partial) and cheat sheets (3.4a). The first three were each followed by
an `/impeccable critique` pass whose fixes are their own merged PRs, and
**every finding from all three passes is closed**. The snapshots are in
`.impeccable/critique/` and are worth reading before touching those surfaces —
they carry measured numbers and the reasoning behind decisions that look
arbitrary otherwise. **All four passes are closed** — 3.4a's is the newest and
the harshest (19/40 against 23, 21 and 24), and its fixes are in the slice
rather than in a follow-up PR because 3.4a had not merged when it ran.

**Phase 1 — walking skeleton** — auth, league creation, join-by-code, the
design foundation, the live lobby and the deploy all landed long ago.

**5.5b (official lineups) was checked against the official table, not against
itself.** The deploy of `2dcc064` logged `Migrations changed — restarting
eurovafliai-pb` and `worker is online`. Before it, production's round 2 was
scored on round 1's hand-typed lineups (only round 1 had any): Laurynas Birutis
145.1 and Kalaškračiai 79.15 where the official game says 159.9 and 94.15. The
worker's first fantasy pass, two minutes after start, logged `lineups · apply
round 1 / 2 / 3 · applied · 8 of 8 lineups … Every round total matches the
official one`. Read from the database afterwards (read-only, Python's
`sqlite3` with `mode=ro`, since the box has no `sqlite3` binary): every
`round_lineups` row for rounds 1–3 is `synced`, and round 2's snapshot is
159.9 / 149.15 / 140.55 / 139.15 / 127.25 / 110.9 / 95.25 / 94.15 — the official
round-2 table to the hundredth, team for team. Round 1 moved by one typing
slip: Monikutės Naktys 165.7 → 164.6, which is the official figure. The run
report on the Fantasy sync page lists each team's formation and captain with
both totals; four of the five formations appear in round 2 alone.

**7.2 (the free-agent scout) was checked on 11 October 2026, the morning after
the deploy of `47f497b`.** The worker had already done its part:
- `outlooks · euroleague, basketnews · 526 written`.
- Both linked leagues' first positions read: the Fantasy Challenge league
  335 added, 213 linked, 1 unplaced; BasketNews 188 added, 188 linked, 7
  unplaced; no questions either way.
- `scout reasons · 17 written`: round 4, prompt `scout-moves-3`, 24 reasons
  for 8 members and 20 for 9. All 44 are two sentences, 159–232 characters,
  with no guard refusal or retry.
- One sweep tick failed at the restart (`Something went wrong.`, 20:37:54)
  and has not repeated.

A fresh backup (`eurovafliai-20261011112721.zip`) went first. Then the E2025
backfill ran from `/var/www/eurovafliai`, on the fnm Node 24 that the backup
service uses (the box's plain `node` is v22):
- `stats:sync -- --season=E2025 --all` made 34 passes in 32 minutes: **7,130
  lines**, 402 fixtures, 0 corrected, no problems. Six of those minutes were
  the feed's 429 waits. That is 120 more lines than the local copy, from
  production's larger pool.
- `stats:starters -- --season=E2025` read 0 games and wrote 0 rows, because
  the sync stores starts itself.
- Starts: 3,179 started, 3,951 off the bench, 0 unknown.
- Both commands re-run wrote nothing.

The current season did not move. A hash of every pool average
(`ae36b68eb9a1`), the 8 E2026 standings tables (`7c807814586c`), the 959
E2026 lines and the doorbell's 0 unmatched codes was taken before and after,
and every value matched. No E2025 snapshot was written.
`stats:prev -- --check` matched 233 players to the official table with no
PIR disagreement. Plain `stats:prev` was not run. The worker's next passes
read the new lines on their own (`84 written`, then `72 written`): 612
outlooks, the extra ones mostly players with no E2026 game who now rate on
last season. Its own E2026 schedule request met one 429 during the backfill
and retried, as designed. The error log is empty.

## Trades and matchday reads (#239)

Deployed `86da196` on 15 December 2026 at 22:42 UTC: CI green on `main`,
the deploy workflow's log ends `Deployed 86da196…`, and both PM2 apps
reloaded (`worker is online`). No migration, so PocketBase was not
restarted. Checked on the box by more than a 200:
- `git rev-parse` in `/var/www/eurovafliai` is `86da196`; the built server
  chunk for `src/lib/live/queries.ts` contains the new `person_code` read.
- The web error log's last entry stayed the 21:50 failure from before the
  deploy; nothing new after the reload.
- PocketBase's request log from 22:42 to 00:37: about 9,100 requests, none
  refused. The maintainer's visits to the Trades page and League Home read
  the moved players' points in three slices (50 + 50 + 18 ids) and the names
  in slices, and League Home read players by person code instead of the
  whole pool.

PocketBase writes its request log a few minutes behind, so a check made
right after a reload sees nothing yet; wait, then read.

What this deploy did not settle: the matchday change saved about 20 ms of
database time, not the larger gain estimated, and the maintainer found
League Home no faster. Rebuilding visit timelines from PocketBase's log and
reading Nginx's access log for the same seconds is what found the real
costs (the season read on Stats and My Team, the double render, the
prefetch waves) and led to the timed log above.

## The speed work of 16 and 17 December

Seven PRs reached production in two deploys. CI on `main` cancels a run when
a newer merge lands, so #241 to #245 deployed together as `7f70278`
(17 December, 21:12 UTC) and #246 as `cfc5c75` (21:45 UTC). Neither shipped a
migration. After each, checked on the box:
- `git rev-parse` matched, both PM2 apps online, the web error log empty.
- `7f70278`'s build carries the loading pages' `loading-arrives` keyframes in
  its CSS and the render-once `updated >=` check in its client chunks.
- The vhost: the timing lines were copied into the live file at 21:06 UTC
  (backup in `/root/eurovafliai.labrium.online.before-timing-20261217`),
  `nginx -t` passed (its three `protocol options redefined` warnings belong
  to sibling sites), and the reload was clean. The new log's first line was
  `GET /login … 200 … rt=0.016 urt=0.015`. The next deploy's vhost comparison
  raised no warning.

**Measured with the timed log**, server time per navigation in
eurovafliai-26-27. On `7f70278`: Standings 0.26–0.29 s, Matchday
0.30–0.34 s, Scout 0.30–0.36 s, Lineup 0.35 s, Recap 0.30–0.68 s, Trades
0.45–0.53 s, Home 0.55–0.56 s, Stats 2.65–2.68 s, My Team 2.92–3.59 s. On
`cfc5c75`: My Team 0.90 s and Stats 0.96 s; the rest within their earlier
range. The Hostinger league read the same after `cfc5c75` (My Team 1.00 s,
Stats 1.02 s, the rest 0.29–0.61 s).

How the two slow pages were found: their PocketBase timelines on `7f70278`
showed every data read done by about 0.5 s, then no database activity for
2.9 s (My Team) and 2.0 s (Stats) before the shell read the league. A CPU
profile of `leagueStats` on a production-sized synthetic league put 78% of
it in `optimizeLineup`. On `cfc5c75` that gap is 0.33 s on both pages.

On `7f70278` a Matchday visit had one page payload, not two, and its
prefetches were the navigation's alone: about seven a navigation, down from
about thirty a render twice over.

The timed log's `rt` is the server's; a phone adds its network and
rendering. Reading it: leave `/pb/api/realtime` out (its `rt` is how long a
stream stayed open), and count an `_rsc=` request over about 4 KB as a
navigation, under it as a prefetch.

## League Stats stored (#248)

Deployed `83460fb` on 17 December 2026 at 22:29 UTC, the first migration of
the speed work. The deploy log reads `Migrations changed — restarting
eurovafliai-pb to apply them`, `PocketBase healthy`, `worker is online`, then
`Deployed 83460fb…`. One worker sweep tick failed at 22:28:59, the moment
PocketBase restarted, as on earlier migration deploys; it did not repeat.

The worker's first league stats pass, 90 seconds after start, wrote both
leagues in season (`league stats · 2 written, 0 current`): eurovafliai-26-27
at 65,335 bytes and hostinger-ca-hiorai at 67,367. The pass logs only when it
writes, and the next four (22:31 to 22:34) logged nothing: the basis held
still with no input changing, so pages can use the rows.

Measured with the timed Nginx log on eurovafliai-26-27 at 22:35 UTC: Stats
0.496 s (0.964 s on `cfc5c75`), My Team 0.758 s (0.899 s). PocketBase's log
for the same seconds has a `league_stats` read at 22:35:03 (My Team) and
22:35:14 (Stats) and no 1,000-row `player_game_stats` page read by a
member. Home took 1.053 s on its first visit after the restart, which
loads the route's code; it was 0.52–0.56 s before.

The worker's error log also showed the club standings pass failing earlier
that day (12 in a row by 19:54 UTC): the Euroleague feed answered 404 for
`rounds/18/basicstandings`. Unrelated to this deploy; nothing new after 19:54.
