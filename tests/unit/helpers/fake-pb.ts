import type PocketBase from "pocketbase";

/**
 * A PocketBase stand-in for unit tests — the first fake in this repo, and
 * built to be strict rather than convenient.
 *
 * The worker's sweep is I/O from end to end: read the live drafts, read their
 * picks, write a pick, write the advance. That is exactly the code a real
 * database exercises well and a mock exercises badly, so two things are
 * deliberate here:
 *
 * - **The unique indexes are enforced.** `picks` carries the same two
 *   composite indexes as `pb/pb_migrations/1788267300_created_picks.js`, and a
 *   violation throws the error shape PocketBase 0.39 actually returns
 *   (`response.data.<field>.code === "validation_not_unique"`). Without that,
 *   a test could "prove" a race is handled while the real backstop is missing.
 * - **An unsupported query throws.** A fake that quietly ignored part of a
 *   query would return the wrong rows and make broken code pass — and that
 *   applies to every option, not just `filter`. An unparseable filter, a
 *   multi-field sort, a sort on a field the fixtures do not carry, an `expand`
 *   of a relation this file does not know, or an option it has never heard of
 *   all throw, so the failure is a message rather than a mystery. Extending
 *   this file is the intended response.
 *
 * It is not a PocketBase emulator, and the integration proof lives in
 * `tests/e2e/worker.spec.ts`, which drives the sweep against the real thing.
 */

export type FakeRecord = Record<string, unknown> & { id: string };
export type FakeDb = Record<string, FakeRecord[]>;

/**
 * A unique index as the migrations declare it.
 *
 * `whereEmpty` is a partial unique: only rows whose named field is unset
 * (null, undefined, or "") take part — `idx_roster_memberships_active_player`.
 * `whereSet` is the opposite: only rows where it is set — `idx_players_fantasy_id`.
 */
export type UniqueIndex =
  | string[]
  | { fields: string[]; whereEmpty: string }
  | { fields: string[]; whereSet: string };

/** Mirrors the unique indexes the migrations declare. */
const DEFAULT_UNIQUE: Record<string, UniqueIndex[]> = {
  picks: [
    ["draft", "overall_no"],
    ["draft", "player"],
  ],
  // `unique(member)` — one cheat sheet per membership. Single-column, and safe
  // as one because a relation is never the unset `0` that makes a unique index
  // on a bare number a trap.
  cheat_sheets: [["member"]],
  // `unique(player, season, game_code)` — the index 4.1's whole
  // failure-recovery story rests on, so the fake enforces it too. Without it a
  // test of "re-running an import is safe" would pass against a fake that
  // happily stored the same game twice.
  player_game_stats: [["player", "season", "game_code"]],
  // `unique(season)`: the season's one official club table.
  club_standings: [["season"]],
  // `unique(league, season, round)` — 4.5's snapshot cache. A second ingest
  // of the same round must update the row, not copy it.
  standings_snapshots: [["league", "season", "round"]],
  // Partial unique (league, player) while `to_date` is empty — one active
  // roster per player. A closed window (5.2) must not collide.
  roster_memberships: [{ fields: ["league", "player"], whereEmpty: "to_date" }],
  // `unique(league, member, season, round)` — 9.3's lineup. A resubmit updates
  // the round's lineup; it never scores the same round twice.
  round_lineups: [["league", "member", "season", "round"]],
  // `unique(source, source_key)` — 9.4's news. Reading the same page every
  // hour must update one row, never stack twenty-four copies of one injury.
  player_news: [["source", "source_key"]],
  // `unique(season, game_code)` — 10.7's schedule. A pass runs every fifteen
  // minutes over four hundred rows and must not copy a single one of them.
  fixtures: [["season", "game_code"]],
  // Partial unique `fantasy_id` while set — one pool row per official player.
  // Partial unique `slug` while set (S28) on players, leagues and, per
  // league, teams.
  // Partial unique `basketnews_id` while set: one pool row per BasketNews player.
  players: [
    { fields: ["fantasy_id"], whereSet: "fantasy_id" },
    { fields: ["basketnews_id"], whereSet: "basketnews_id" },
    { fields: ["slug"], whereSet: "slug" },
  ],
  // Partial unique `open_key` while set (7.2 D): one open question per player
  // or roster per league, even when two passes race.
  position_questions: [{ fields: ["open_key"], whereSet: "open_key" }],
  source_player_questions: [["provider", "season", "source_id"]],
  basketnews_roster_batches: [["league", "season", "round", "target_hash"]],
  transactions: [{ fields: ["league", "source_provider", "source_event_id", "source_leg"], whereSet: "source_event_id" }],
  leagues: [{ fields: ["slug"], whereSet: "slug" }],
  league_members: [{ fields: ["league", "slug"], whereSet: "slug" }],
  // `unique(league, season, round, kind, member)` — 7.0's write-ups. An
  // unset relation is '' in PocketBase, so the store writes it explicitly and
  // two league-wide rows for one round collide here as they do there.
  ai_writeups: [["league", "season", "round", "kind", "member"]],
};

/**
 * Which collection a relation field points at, so `expand` can be honoured
 * rather than ignored. Only the relations the app expands are listed; asking
 * to expand anything else throws, like every other unsupported option here.
 */
const DEFAULT_RELATIONS: Record<string, Record<string, string>> = {
  chat_messages: { author: "league_members" },
  roster_memberships: { player: "players", member: "league_members" },
  league_members: { user: "users" },
};

export type FakeHooks = {
  /**
   * Runs before a create lands — the seam for staging a race. Throw from it to
   * simulate a failure, or write into `db` to simulate somebody else getting
   * there between the sweep's read and its write.
   */
  beforeCreate?(collection: string, data: Record<string, unknown>): void;
  /** The same seam on the read side: throw to fail one collection's query. */
  beforeList?(collection: string, filter: string): void;
  beforeUpdate?(collection: string, id: string, data: Record<string, unknown>): void;
};

export type FakePb = {
  /** Cast to the real client type. The sweep only ever calls what is implemented here. */
  client: PocketBase;
  db: FakeDb;
  /** Every write, in order: `create picks`, `update drafts:abc`. */
  writes: string[];
  rows(collection: string): FakeRecord[];
};

function uniqueApplies(
  spec: UniqueIndex,
  record: Record<string, unknown>,
): boolean {
  if (Array.isArray(spec)) return true;
  const field = "whereEmpty" in spec ? spec.whereEmpty : spec.whereSet;
  const value = record[field];
  const empty = value === undefined || value === null || value === "";
  return "whereEmpty" in spec ? empty : !empty;
}

function uniqueFields(spec: UniqueIndex): string[] {
  return Array.isArray(spec) ? spec : spec.fields;
}

export function fakePb(options: {
  data: FakeDb;
  uniqueIndexes?: Record<string, UniqueIndex[]>;
  hooks?: FakeHooks;
}): FakePb {
  const db: FakeDb = {};
  for (const [name, rows] of Object.entries(options.data)) {
    db[name] = rows.map((row) => ({ ...row }));
  }
  const unique = options.uniqueIndexes ?? DEFAULT_UNIQUE;
  const hooks = options.hooks ?? {};
  const writes: string[] = [];
  let sequence = 0;

  function rows(collection: string): FakeRecord[] {
    db[collection] ??= [];
    return db[collection];
  }

  /** `expand` as PocketBase does it: the related row nested under `expand`. */
  function expanded(
    collection: string,
    record: FakeRecord,
    expand?: string,
  ): FakeRecord {
    if (!expand) return { ...record };
    const out: FakeRecord = { ...record, expand: {} };
    for (const field of expand.split(",").map((part) => part.trim())) {
      const target = DEFAULT_RELATIONS[collection]?.[field];
      if (!target) {
        throw new Error(
          `fake-pb has no relation for ${collection}.${field} — add it to DEFAULT_RELATIONS`,
        );
      }
      const related = rows(target).find((row) => row.id === record[field]);
      if (related) {
        (out.expand as Record<string, unknown>)[field] = { ...related };
      }
    }
    return out;
  }

  function service(collection: string) {
    const list = (options?: {
      filter?: string;
      sort?: string;
      fields?: string;
      expand?: string;
    }) => {
      onlySupported(options, ["filter", "sort", "fields", "expand"]);
      // PocketBase answers 400 past this, measured on 0.39: a read that builds
      // one OR term per id stops working at roughly 130 ids.
      if ((options?.filter ?? "").length > MAX_FILTER_LENGTH) throw new Error("max filter length limit reached");
      hooks.beforeList?.(collection, options?.filter ?? "");
      const found = rows(collection).filter((record) =>
        matches(record, options?.filter),
      );
      return sorted(found, options?.sort).map((record) =>
        project(expanded(collection, record, options?.expand), options?.fields),
      );
    };

    return {
      async getFullList<T>(options?: {
        filter?: string;
        sort?: string;
        fields?: string;
        expand?: string;
      }): Promise<T[]> {
        return list(options) as T[];
      },

      async getList<T>(
        page: number,
        perPage: number,
        options?: { filter?: string; sort?: string; expand?: string },
      ): Promise<{
        page: number;
        perPage: number;
        totalItems: number;
        totalPages: number;
        items: T[];
      }> {
        const all = list(options);
        const start = (page - 1) * perPage;
        return {
          page,
          perPage,
          totalItems: all.length,
          totalPages: Math.ceil(all.length / perPage),
          items: all.slice(start, start + perPage) as T[],
        };
      },

      async getOne<T>(id: string, options?: { fields?: string }): Promise<T> {
        onlySupported(options, ["fields"]);
        const found = rows(collection).find((record) => record.id === id);
        if (!found) throw notFound(collection, id);
        return project({ ...found }, options?.fields) as T;
      },

      async create<T>(
        body: Record<string, unknown>,
        options?: { expand?: string },
      ): Promise<T> {
        onlySupported(options, ["expand"]);
        hooks.beforeCreate?.(collection, body);
        for (const spec of unique[collection] ?? []) {
          if (!uniqueApplies(spec, body)) continue;
          const fields = uniqueFields(spec);
          const clash = rows(collection).some(
            (record) =>
              uniqueApplies(spec, record) &&
              fields.every((field) => record[field] === body[field]),
          );
          if (clash) throw notUnique(fields);
        }
        sequence += 1;
        const record: FakeRecord = {
          id: `${collection}_${sequence}`,
          created: stamp(sequence),
          ...body,
        };
        rows(collection).push(record);
        writes.push(`create ${collection}`);
        return expanded(collection, record, options?.expand) as T;
      },

      async update<T>(
        id: string,
        body: Record<string, unknown>,
        options?: object,
      ): Promise<T> {
        onlySupported(options, []);
        hooks.beforeUpdate?.(collection, id, body);
        const found = rows(collection).find((record) => record.id === id);
        if (!found) throw notFound(collection, id);
        const merged = { ...found, ...body };
        for (const spec of unique[collection] ?? []) {
          if (!uniqueApplies(spec, merged)) continue;
          const fields = uniqueFields(spec);
          const clash = rows(collection).some(
            (record) =>
              record.id !== id &&
              uniqueApplies(spec, record) &&
              fields.every((field) => record[field] === merged[field]),
          );
          if (clash) throw notUnique(fields);
        }
        Object.assign(found, body);
        writes.push(`update ${collection}:${id}`);
        return { ...found } as T;
      },

      async delete(id: string, options?: object): Promise<boolean> {
        onlySupported(options, []);
        const list = rows(collection);
        const at = list.findIndex((record) => record.id === id);
        if (at === -1) throw notFound(collection, id);
        list.splice(at, 1);
        writes.push(`delete ${collection}:${id}`);
        return true;
      },
    };
  }

  const client = { collection: service } as unknown as PocketBase;
  return { client, db, writes, rows };
}

/**
 * Split on an operator at **paren depth zero**, so a bracketed group stays
 * whole.
 *
 * The reason this exists rather than a `String#split`: 4.3's
 * `readExistingStats` writes `season = "E2026" && (game_code = 1 || game_code
 * = 2)`, and a naive split on `&&` or `||` shreds that into fragments that do
 * not parse. The previous version refused a mixed filter outright rather than
 * guess at precedence, which was the right call while nothing wrote one — the
 * answer once something does is to honour the brackets, not to guess.
 */
function splitTop(text: string, operator: "&&" | "||"): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (depth === 0 && text.startsWith(operator, i)) {
      parts.push(text.slice(start, i));
      i += operator.length - 1;
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

const MAX_FILTER_LENGTH = 3500;

/**
 * The subset of PocketBase's filter syntax this repo actually writes.
 *
 * `&&` binds looser than `||` here, which is PocketBase's own precedence and
 * the only reading under which the stats filter means what it says.
 */
function matches(record: FakeRecord, filter?: string): boolean {
  const text = filter?.trim();
  if (!text) return true;

  const ands = splitTop(text, "&&");
  if (ands.length > 1) return ands.every((part) => matches(record, part));

  const ors = splitTop(text, "||");
  if (ors.length > 1) return ors.some((part) => matches(record, part));

  // A group with a single term inside it — `(game_code = 1)`, or the whole
  // bracketed OR once it has been split down to one branch.
  const inner = /^\(([\s\S]*)\)$/.exec(text);
  if (inner) return matches(record, inner[1]);
  // Four literal forms, because the app writes all four: single-quoted
  // (the drafts pipeline), double-quoted (the stats store), a bare number
  // (`game_code = 1`, which PocketBase compares numerically) and a bare
  // boolean (`applied = true`, 7.1's correction check).
  const parsed =
    /^(\w+)\s*(!=|>=|=)\s*(?:'([^']*)'|"([^"]*)"|(-?\d+)|(true|false))$/.exec(text);
  if (!parsed) throw new Error(`fake-pb cannot parse filter: ${text}`);
  const [, field, operator] = parsed;
  const value = parsed[3] ?? parsed[4] ?? parsed[5] ?? parsed[6] ?? "";
  // PocketBase compares an unset field as empty, not as undefined.
  const actual =
    record[field] === undefined || record[field] === null
      ? ""
      : String(record[field]);
  // `>=` as the sync's due checks write it: a quoted datetime, which compares
  // as text because PocketBase stores it in one sortable format.
  if (operator === ">=") {
    if (parsed[5] !== undefined) return Number(actual) >= Number(value);
    return actual >= value;
  }
  return operator === "=" ? actual === value : actual !== value;
}

/**
 * `fields` as PocketBase implements it: the response carries only what was
 * asked for.
 *
 * Projected rather than ignored, and that is the point of doing it at all — a
 * fake that returned the whole record would let a caller read a field it never
 * requested, pass here, and come back `undefined` in production. The same
 * class of defect as `readPicks` returning the engine's shape.
 */
function project(record: FakeRecord, fields?: string): FakeRecord {
  if (!fields) return record;
  const wanted = fields.split(",").map((field) => field.trim());
  const out: FakeRecord = { id: record.id };
  for (const field of wanted) out[field] = record[field];
  return out;
}

/**
 * Everything this fake understands, per call. `requestKey` is always allowed —
 * every read in this repo passes it — and anything else named here is
 * implemented below. An option that is neither is a silent lie waiting to
 * happen: `expand` ignored returns rows without their relations, and the test
 * asserts against nulls it thinks are real.
 */
function onlySupported(options: object | undefined, supported: string[]): void {
  for (const key of Object.keys(options ?? {})) {
    if (key === "requestKey" || supported.includes(key)) continue;
    throw new Error(
      `fake-pb does not implement the "${key}" option — implement it rather than ignoring it`,
    );
  }
}

function sorted(records: FakeRecord[], sort?: string): FakeRecord[] {
  if (!sort) return records;
  const keys = sort.split(",").map((key) => {
    const descending = key.startsWith("-");
    return { field: descending ? key.slice(1) : key, descending };
  });
  // A field the rows do not carry compares `undefined` against `undefined` for
  // every pair, which scrambles the order instead of failing. `readPicks`
  // depends on `sort: "overall_no"` being honoured for `findUnadvancedPick` and
  // `whoIsOnClock` to be right, so a typo here has to be loud.
  for (const { field } of keys) {
    const missing = records.find((record) => record[field] === undefined);
    if (missing) {
      throw new Error(
        `fake-pb cannot sort by "${field}": record ${missing.id} does not have it`,
      );
    }
  }
  return [...records].sort((a, b) => {
    for (const { field, descending } of keys) {
      const left = a[field] as string | number;
      const right = b[field] as string | number;
      if (left === right) continue;
      const order = left < right ? -1 : 1;
      return descending ? -order : order;
    }
    return 0;
  });
}

/** The shape `isUniqueViolation` reads, as PocketBase 0.39 sends it. */
function notUnique(fields: string[]): unknown {
  return {
    status: 400,
    response: {
      data: Object.fromEntries(
        fields.map((field) => [
          field,
          { code: "validation_not_unique", message: "Value must be unique." },
        ]),
      ),
    },
  };
}

function notFound(collection: string, id: string): Error {
  const error = new Error(`fake-pb: no ${collection} record ${id}`);
  Object.assign(error, { status: 404 });
  return error;
}

/** Monotonic, so `sort: "-created"` orders by insertion. */
function stamp(sequence: number): string {
  return new Date(Date.UTC(2026, 8, 2, 12, 0, sequence))
    .toISOString()
    .replace("T", " ");
}
