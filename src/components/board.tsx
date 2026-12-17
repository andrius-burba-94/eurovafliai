/**
 * The board's own components — the shared vocabulary every surface is built
 * from. See DESIGN.md and the direction contract in `src/app/layout.tsx`.
 *
 * The arena interface keeps the board's explicit waiting, filled and live
 * states while using slate surfaces and the approved semantic palette. A
 * row's state stays on the row, with a word as well as a visual treatment.
 *
 * The words are CONTEXT.md's: a **slot** is a position on the **board**. An
 * earlier draft of this file invented "bay" and put it in a page headline,
 * which is exactly the drift CONTEXT.md exists to prevent.
 */
import Link from "next/link";
import type { ReactNode } from "react";

import {
  SPARK_HEIGHT,
  SPARK_WIDTH,
  sparklinePoints,
  sparklineSentence,
} from "@/lib/charts/sparkline";
import { InfoTip } from "@/components/info-tip";
import type { PlayerFixture } from "@/lib/fixtures/types";
import { clubLabel } from "@/lib/clubs/labels";

type SlotState = "waiting" | "filled" | "live" | "correction" | "transit";

const SLOT_RULE: Record<SlotState, string> = {
  waiting: "slot-waiting",
  filled: "slot-filled",
  live: "slot-live",
  // `slot-correction` has existed in `globals.css` since 1.4 and was
  // unreachable through this component: a row that had just been refused could
  // not be struck in ink, which is exactly what this system's error material
  // is for. The pool needed it so a refusal can be shown *on the row that was
  // tapped* rather than only above the search box.
  correction: "slot-correction",
  // A row in your hand, on its way somewhere — 3.4b's cheat-sheet reorder.
  //
  // It is a *state* rather than a class the caller composes on, and that is a
  // correctness point rather than a tidiness one. The first version passed
  // `slot-filled` and added `slot-transit` through `className`, which requires
  // one `border-top` shorthand to reliably beat another at equal specificity —
  // and in the dev server's split stylesheets it does not. The computed style
  // came back **1px dashed**: the width from one rule and the style from the
  // other, a material that exists in neither. Two rules for one border is the
  // bug; one state is the fix.
  transit: "slot-transit",
};

/**
 * `column` is for focused forms and reading; `wide` gives the lineup,
 * matchday, pool, league analytics and draft room room beside the sidebar.
 * Below `lg`, both keep a comfortable phone measure. See ADR-0009.
 */
export const MEASURE = {
  column: "max-w-3xl",
  /** 48rem on phones, then up to 80rem for information-rich league views. */
  wide: "max-w-3xl lg:max-w-7xl",
  /** As wide, then up to 110rem on a big monitor: a game's two box scores side by side. */
  broad: "max-w-3xl lg:max-w-7xl 2xl:max-w-[110rem]",
} as const;

export type Measure = keyof typeof MEASURE;

/**
 * The wordmark and the season: the way home, which is what a masthead is for.
 *
 * One link over both clauses rather than two: "Eurovafliai" and the season are
 * one identity, and two adjacent links to the same place give a screen-reader
 * rotor the destination twice. The compact phone rail hides the season label
 * to leave room for the league switcher; the brand mark remains.
 *
 * It was the whole of `TopRail` until ADR-0008 moved navigation into the app
 * shell; the shell draws it in the sidebar and the phone header, and the
 * surfaces outside the shell draw it in `BareRail`.
 */
export function Masthead({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      href="/"
      className="-mx-2 flex min-h-11 min-w-0 items-center gap-2 px-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-live"
    >
      <span aria-hidden="true" className="waffle-mark size-7 shrink-0" />
      <span className={`flex min-w-0 flex-col ${compact ? "max-sm:sr-only" : ""}`}>
        <span className="display whitespace-nowrap text-xl leading-none">
          Euro<span className="text-live">vafliai</span>
        </span>
        {/* The phone header shares its line with the switcher and the panel
            button, and a 390px screen has no room left for the season. */}
        <span className={`slot-label text-ink-soft ${compact ? "hidden" : ""}`}>
          Euroleague 2026&ndash;27
        </span>
      </span>
    </Link>
  );
}

/**
 * The masthead alone, on the surfaces that stand outside the shell: sign-in,
 * not-found and the two error pages. They have no session to build a nav from,
 * or no guarantee that one can be read.
 */
export function BareRail() {
  return (
    <header className="border-b border-rail/40">
      <div className="mx-auto flex w-full max-w-3xl items-baseline px-5 py-4 sm:px-8">
        <Masthead />
      </div>
    </header>
  );
}

/**
 * The page's own column, for the surfaces outside the app shell. Inside it,
 * `AppShell` draws the same `<main>` at one of the two `MEASURE`s.
 */
export function Sheet({
  children,
  testId,
}: {
  children: ReactNode;
  testId?: string;
}) {
  return (
    <main
      id="main"
      data-testid={testId}
      className={`mx-auto flex w-full ${MEASURE.column} flex-1 flex-col gap-8 px-5 py-8 sm:gap-slot sm:px-8 sm:py-12`}
    >
      {children}
    </main>
  );
}

/** Row widths that vary the way real names do, so a column of bones reads as a list and not a stripe. */
const BONE_WIDTHS = ["w-[72%]", "w-[58%]", "w-[66%]", "w-1/2", "w-[62%]", "w-[45%]", "w-[70%]", "w-[54%]"] as const;
const boneWidth = (index: number) => BONE_WIDTHS[index % BONE_WIDTHS.length];

/**
 * The route-level loading fallback: the page it stands in for, drawn as its
 * shapes (header, hero figure, rows) before its data arrives, so a navigation
 * keeps the page's layout instead of flashing a sentence.
 *
 * Deliberately **not** a `Sheet`/`<main>`: the App Router streams this beside
 * the resolving page, and two `<main id="main">` would break the skip link
 * (slice 8.4). Same column measure as `AppShell`, no landmark.
 *
 * Since 11.1 it also draws the app shell's frame, because the shell is
 * rendered by each page, and a fallback without it made the sidebar vanish for
 * the length of every navigation. The phone's tab bar is drawn for the same
 * reason. The bones fade in after a beat, so a quick navigation shows nothing
 * at all; assistive tech hears `label`.
 */
export function LoadingPage({ label, measure = "wide", children }: { label: string; measure?: Measure; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1">
      <div aria-hidden="true" className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-panel-border bg-stock-sunk px-4 py-3 lg:flex">
        <span className="bone mt-1 h-8 w-36" />
        <span className="mt-6 flex flex-col gap-4 px-3">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index} className={`bone h-4 ${boneWidth(index)}`} />
          ))}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div aria-hidden="true" className="min-h-14 border-b border-panel-border lg:hidden" />
        <div className={`mx-auto flex w-full min-w-0 ${MEASURE[measure]} flex-1 flex-col gap-6 px-5 pt-7 pb-28 sm:gap-7 sm:px-8 sm:pt-9 lg:pb-12`}>
          <p role="status" className="sr-only">
            {label}
          </p>
          <div aria-hidden="true" className="loading-in flex flex-col gap-6 sm:gap-7">
            {children}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="fixed inset-x-0 bottom-0 z-30 h-(--tabs-height) border-t border-panel-border bg-stock-sunk lg:hidden" />
    </div>
  );
}

/** A `PageHeader` before its words: the eyebrow, the display title, the lead. `crest` leads a team's or a player's header. */
export function BoneHeader({ crest, action = false }: { crest?: "round" | "portrait"; action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-1 items-end gap-4">
        {crest === "round" ? <span className="bone size-14 shrink-0 rounded-full" /> : null}
        {crest === "portrait" ? <span className="bone h-20 w-16 shrink-0" /> : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <span className="bone h-3 w-24" />
          <span className="bone h-9 w-3/4 max-w-80 sm:h-11" />
          <span className="bone h-4 w-full max-w-md" />
        </div>
      </div>
      {action ? <span className="bone h-11 w-40 rounded-lg" /> : null}
    </div>
  );
}

/** The page's answer at scoreboard size (DESIGN.md: lead with the answer), with up to two smaller figures beside it. */
export function BoneFigure({ beside = 0 }: { beside?: 0 | 1 | 2 }) {
  return (
    <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
      <span className="flex flex-col gap-2">
        <span className="bone h-3 w-20" />
        <span className="bone h-14 w-40 sm:h-16" />
      </span>
      {Array.from({ length: beside }, (_, index) => (
        <span key={index} className="flex flex-col gap-2">
          <span className="bone h-3 w-16" />
          <span className="bone h-9 w-24" />
        </span>
      ))}
    </div>
  );
}

/** A framed `Bank` of rows: a crest or patch, a name, a figure. */
export function BoneRows({ rows, lead = "crest", titled = true }: { rows: number; lead?: "crest" | "patch" | "rank"; titled?: boolean }) {
  return (
    <div className="bank-framed flex flex-col gap-3">
      {titled ? <span className="bone h-6 w-44" /> : null}
      <span className="flex flex-col">
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} className="flex min-h-11 items-center gap-3 border-b border-panel-border py-2 last:border-b-0">
            {lead === "crest" ? <span className="bone size-7 shrink-0 rounded-full" /> : null}
            {lead === "patch" ? <span className="bone h-6 w-6 shrink-0" /> : null}
            {lead === "rank" ? <span className="bone h-4 w-5 shrink-0" /> : null}
            <span className="min-w-0 flex-1">
              <span className={`bone block h-4 ${boneWidth(index)}`} />
            </span>
            <span className="bone h-4 w-12 shrink-0" />
          </span>
        ))}
      </span>
    </div>
  );
}

/** Game tiles: two clubs and a score each, as the round's schedule and the side panel lay them out. */
export function BoneTiles({ count }: { count: number }) {
  return (
    <span className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="flex min-h-16 items-center gap-3 rounded-card border border-panel-border px-3 py-2.5">
          <span className="flex flex-1 flex-col gap-2">
            <span className="flex items-center gap-2">
              <span className="bone size-6 rounded-full" />
              <span className="bone h-3.5 w-14" />
              <span className="bone ml-auto h-4 w-8" />
            </span>
            <span className="flex items-center gap-2">
              <span className="bone size-6 rounded-full" />
              <span className="bone h-3.5 w-16" />
              <span className="bone ml-auto h-4 w-8" />
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}

/** A strip of labelled figures, as a team's profile and a player's season lay them out. */
export function BoneStrip({ cells }: { cells: 4 | 8 }) {
  return (
    <span className={`grid grid-cols-2 gap-px overflow-hidden rounded-card border border-panel-border bg-panel-border sm:grid-cols-4 ${cells === 8 ? "2xl:grid-cols-8" : ""}`}>
      {Array.from({ length: cells }, (_, index) => (
        <span key={index} className="flex flex-col gap-2 bg-stock px-4 py-3">
          <span className="bone h-3 w-16" />
          <span className="bone h-7 w-20" />
        </span>
      ))}
    </span>
  );
}

/** Lines of prose: a written round, a deal's note. */
export function BoneText({ lines }: { lines: number }) {
  return (
    <span className="flex max-w-[62ch] flex-col gap-2.5">
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className={`bone h-4 ${index === lines - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </span>
  );
}

/** The standings' podium: second, first, third, by height. */
export function BonePodium() {
  return (
    <span className="grid grid-cols-3 items-end gap-3 sm:max-w-xl">
      {["h-24", "h-32", "h-20"].map((height, index) => (
        <span key={index} className="flex flex-col items-center gap-2">
          <span className="bone size-10 rounded-full" />
          <span className={`bone w-full rounded-card ${height}`} />
        </span>
      ))}
    </span>
  );
}

/** The draft board: a column per team, a slot per round. */
export function BoneBoard({ teams, rounds }: { teams: number; rounds: number }) {
  return (
    <span className="grid gap-1.5 overflow-hidden" style={{ gridTemplateColumns: `repeat(${teams}, minmax(4.5rem, 1fr))` }}>
      {Array.from({ length: teams * rounds }, (_, index) => (
        <span key={index} className="bone h-14" />
      ))}
    </span>
  );
}

/** The lineup's court: five starters in a three-and-two, the bench below. */
export function BoneCourt() {
  return (
    <span className="flex flex-col items-center gap-6 rounded-card border border-panel-border px-4 py-8">
      {[3, 2].map((count, row) => (
        <span key={row} className="flex justify-center gap-6 sm:gap-10">
          {Array.from({ length: count }, (_, index) => (
            <span key={index} className="flex flex-col items-center gap-2">
              <span className="bone size-16 rounded-full sm:size-20" />
              <span className="bone h-3.5 w-16" />
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** A game's scoreboard: two clubs, two scores, the state between them. */
export function BoneScoreboard() {
  return (
    <span className="flex items-center justify-between gap-4 rounded-card border border-panel-border px-4 py-5 sm:px-8">
      <span className="flex flex-col items-center gap-2">
        <span className="bone size-14 rounded-full sm:size-20" />
        <span className="bone h-4 w-20" />
      </span>
      <span className="flex flex-col items-center gap-2">
        <span className="bone h-12 w-32 sm:h-16 sm:w-44" />
        <span className="bone h-3 w-16" />
      </span>
      <span className="flex flex-col items-center gap-2">
        <span className="bone size-14 rounded-full sm:size-20" />
        <span className="bone h-4 w-20" />
      </span>
    </span>
  );
}

/**
 * Marker-struck recovery control for `error.tsx` / `global-error.tsx`.
 * `SubmitButton` needs a form; these pages retry in place.
 */
export const retryButtonStyles =
  "min-h-11 min-w-11 w-full rounded-lg bg-live px-5 py-3 text-base font-bold text-live-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-live sm:w-auto";

/**
 * First-use / no-data copy inside a Bank. Test ids stay on this `<p>` so E2E
 * parent selectors still land on the framed Bank rather than a nested wrapper.
 */
export function EmptyNotice({
  children,
  testId,
}: {
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p
      data-testid={testId}
      className="min-w-0 text-sm break-words text-ink-soft"
    >
      {children}
    </p>
  );
}

/**
 * A section of the board. The heading is a slot label, so a section reads as a
 * column head on the wall rather than as a card in a stack of cards.
 */
export function Bank({
  label,
  children,
  aside,
  framed = false,
  testId,
  info,
  toolbar,
}: {
  label: string;
  children: ReactNode;
  aside?: ReactNode;
  framed?: boolean;
  testId?: string;
  /** What the section means, behind an "i" beside its heading rather than a paragraph under it. */
  info?: ReactNode;
  /** Controls for the whole section, on the heading's line where there is room. */
  toolbar?: ReactNode;
}) {
  // A section with a heading it is not associated with is an unnamed region:
  // a screen reader lands in it and is told nothing, while the heading it
  // belongs to sits outside as a sibling. One `id` fixes it for every bank in
  // the app, which is every section on every surface.
  const headingId = `bank-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  return (
    <section
      aria-labelledby={headingId}
      data-testid={testId}
      data-framed={framed ? "true" : undefined}
      className={`${framed ? "bank-framed" : ""} flex flex-col gap-3`}
    >
      <div className={`flex justify-between gap-4 ${toolbar ? "flex-wrap items-center gap-y-3" : "items-baseline"}`}>
        {info ? (
          <span className="flex items-center gap-2">
            <h2 id={headingId} className="display text-xl text-ink sm:text-2xl">
              {label}
            </h2>
            <InfoTip label={`About ${label}`} testId={`${headingId}-info`}>
              {info}
            </InfoTip>
          </span>
        ) : (
          <h2 id={headingId} className="display text-xl text-ink sm:text-2xl">
            {label}
          </h2>
        )}
        {toolbar ? <div className="order-last flex flex-1 basis-full flex-wrap items-center justify-between gap-3 sm:order-none sm:basis-auto">{toolbar}</div> : null}
        {aside ? <span className="text-sm text-ink-soft">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * A run of card blocks. The list counterpart of `Slots`, and separate from it
 * on purpose: `Slots` draws a ruled board (bottom rail, rules between rows)
 * and a run of blocks is a grid of separate objects with a gap between them.
 * Composing one out of the other produced a bottom rail under a gap.
 *
 * `role="list"` is stated for the same reason `Slots` states it: Safari and
 * VoiceOver drop the list roles from a `<ul>` that has `list-style: none` and
 * is a flex container, and draft night is iPhones.
 */
export function CardBlocks({
  children,
  testId,
  label,
  columns = false,
}: {
  children: ReactNode;
  testId?: string;
  label?: string;
  /**
   * Two across from `sm` up. Off by default because the phone is the primary
   * device and a thirteen-player roster in two columns on a 390px screen gives
   * each block about 170px, which cannot hold a name like Valančiūnas beside a
   * patch and a captain control.
   */
  columns?: boolean;
}) {
  return (
    <ul
      aria-label={label}
      data-testid={testId}
      role="list"
      className={`grid gap-2 ${columns ? "sm:grid-cols-2" : ""}`}
    >
      {children}
    </ul>
  );
}

/**
 * One card block: a single subject, segmented off the board.
 *
 * Level 1 of the depth scale and the material Phase 10 added — see
 * ADR-0006 and the `card-block` utility. A block groups a *subject* (a player
 * in a roster, a member's night); a framed `Bank` groups a *task*. They are the
 * same level, so a Bank may hold a run of blocks, and a block may not hold
 * another block.
 *
 * State is carried in the block's own border, the way a row's is carried in its
 * rule — never by a badge parked inside an otherwise normal block. Position
 * is printed by the caller as a patch: a coloured side stripe is the one
 * accent ADR-0011 refuses.
 */
export function CardBlock({
  children,
  testId,
  state = "filled",
  position,
  landed = false,
  className = "",
}: {
  children: ReactNode;
  testId?: string;
  /**
   * The block's three states, named the way a slot's are and carried the same
   * way — in the material, never in a badge parked inside it.
   *
   * Three rather than `Slot`'s six: a subject is held, on the clock, or not
   * there yet. `transit`, `standing` and `correction` are things that happen to
   * a *row* — a sheet entry in your hand, a paused board, a refusal — and
   * inventing block materials for them would be three declarations nothing
   * renders.
   */
  state?: BlockState;
  /** Recorded as `data-position`; the caller prints the G/F/C patch. */
  position?: "G" | "F" | "C";
  /** Plays the card-landing motion once. Inert under `prefers-reduced-motion`. */
  landed?: boolean;
  className?: string;
}) {
  return (
    <li
      data-testid={testId}
      data-state={state}
      data-position={position}
      className={`${BLOCK_MATERIAL[state]} ${landed ? "card-lands" : ""} ${className} flex min-w-0 flex-col gap-2`}
    >
      {children}
    </li>
  );
}

export type BlockState = "filled" | "live" | "waiting";

/**
 * One declaration per material, looked up rather than composed.
 *
 * The position edge is suppressed for `live` and `waiting` deliberately. On a
 * live block the marker owns the border — a hue on one edge of it would be a
 * second thing claiming the same boundary — and on a waiting block there is no
 * player to have a position.
 */
const BLOCK_MATERIAL: Record<BlockState, string> = {
  filled: "card-block",
  live: "card-block-live",
  waiting: "card-block-waiting",
};


/**
 * Five games, drawn — slice 10.6.
 *
 * Follows the recipe `BackArrow` established and DESIGN.md records: inline
 * `<svg>`, one stroke, `currentColor`, no fill, no package. There is no chart
 * library in this project and adding one to draw four line segments would be
 * the largest dependency in the repo by a wide margin.
 *
 * **The picture is `aria-hidden` and the sentence is the content.** Five marks
 * announced individually are five announcements of nothing, and a bare
 * "sparkline" label tells a screen-reader user only that they are missing
 * something. So the marks are hidden and `sparklineSentence` says the numbers
 * out loud, oldest first, before it says the reading — the same split
 * `RosterRadar` makes, for the same reason.
 *
 * Renders **nothing** below two games, because one game is a dot rather than a
 * line and a single mark in a box that means "recent form" reads as a flat trend
 * rather than as an absence of one.
 */
export function Sparkline({
  values,
  what,
  className = "inline-flex h-4 w-[3.125rem]",
  testId,
  format,
}: {
  readonly values: readonly number[];
  /** What the numbers are, for the spoken sentence: "PIR", "points". */
  readonly what: string;
  /**
   * How to say one value. Pass `formatTenths` for any figure this app stores as
   * integer tenths, or the sentence reads "120" where the row shows "12.0".
   */
  readonly format?: (value: number) => string;
  /**
   * Replaces the default box rather than adding to it, and that includes the
   * **display** utility.
   *
   * A hardcoded `inline-flex` here plus a caller's `hidden sm:inline-flex` is
   * two utilities setting one property, and which of them wins comes down to
   * the order Tailwind emits them in rather than to anything written here —
   * the failure `slot-transit` already paid for. So the display belongs to
   * whoever is placing the mark.
   */
  readonly className?: string;
  readonly testId?: string;
}) {
  const points = sparklinePoints(values);
  if (!points) return null;
  return (
    <span className={`items-center ${className}`} data-testid={testId}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
        className="h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        // A five-point line has four joins and two ends; left square they read
        // as a chart drawn by a machine, which is the opposite of the hand this
        // system draws in everywhere else.
        strokeLinecap="round"
        strokeLinejoin="round"
        // The stroke must not thin out when the viewBox is scaled into a 50px
        // cell — at 1.5 units in a 50-unit box it would otherwise land under a
        // pixel and disappear on a phone.
        vectorEffect="non-scaling-stroke"
      >
        <polyline points={points} />
      </svg>
      <span className="sr-only">
        {sparklineSentence(values, what, format)}
      </span>
    </span>
  );
}

/**
 * The fixture line inside a roster block, or nothing at all.
 *
 * Returning `null` when there is no fixture is the whole point: a "—" or a
 * "TBD" would be this app claiming it looked and found nothing, when in fact it
 * has never looked. An empty line is honest and a placeholder is not. That case
 * is real all season, not only before 10.7 landed: a club knocked out has no
 * next game, and no club plays in every round of the playoffs.
 *
 * The draw is a word rather than a coloured dot, per the Letter-Always Rule, and
 * `difficulty` is separately allowed to be absent — an opponent who has played
 * two games has a record too thin to describe, and the line then names the
 * fixture and stops.
 */
export function FixtureNote({
  fixture,
  testId,
}: {
  fixture?: PlayerFixture | null;
  testId?: string;
}) {
  if (!fixture) return null;
  return (
    <span data-testid={testId} className="flex flex-wrap items-baseline gap-x-2 text-sm">
      {/* "vs" at home and "at" away, which is the shorter of the two ways to
          say it and the one the league says out loud. */}
      <span className="text-ink-soft">
        {fixture.atHome ? "vs" : "at"} {clubLabel(fixture.nextOpponent)}
      </span>
      {fixture.difficulty ? (
        <span className="slot-label" data-testid="fixture-difficulty">
          {DIFFICULTY_WORD[fixture.difficulty]}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The difficulty said as a word. Marker is deliberately *not* used for `hard`:
 * it has two jobs already — the clock, and the one act a surface exists for —
 * and a third meaning on a roster is how the marker stops meaning anything.
 */
const DIFFICULTY_WORD: Record<"easy" | "even" | "hard", string> = {
  easy: "Kind draw",
  even: "Even draw",
  hard: "Hard draw",
};

/**
 * One slot. `landed` plays the card-landing motion once — reserved for the row
 * that has genuinely just arrived, and inert under `prefers-reduced-motion`.
 */
export function Slot({
  state = "filled",
  landed = false,
  children,
  testId,
  className = "",
  current = false,
  nowrap = false,
}: {
  state?: SlotState;
  landed?: boolean;
  children: ReactNode;
  testId?: string;
  className?: string;
  /**
   * Keep the row on one line, letting its primary content truncate instead of
   * pushing the trailing action onto a second.
   *
   * A wrapping row is right for a lobby, where a slot holds a name and a
   * label. It is wrong for a thirty-row pool: the action lands right-aligned
   * when it fits and left-aligned at x=32 when it does not, so the button a
   * thumb is reaching for moves between rows depending on how long the name
   * above it is, and rows run 59–107px instead of the 44 they should.
   *
   * Swapped rather than appended, because `flex-wrap` and `flex-nowrap` set the
   * same property: which one wins would come down to the order Tailwind emits
   * them in, not the order they are written here.
   */
  nowrap?: boolean;
  /**
   * The row a keyboard cursor is on. Drawn as a 2px **ink** outline inside the
   * row — the system's own focus material, in ink because marker is the
   * clock's — and announced as `aria-current`.
   *
   * It was a 5% ink wash alone, which measures **1.10:1**: the one place in
   * this system where a state was carried by a fill and no rule at all. The
   * wash stays as an echo; the outline is what carries it.
   */
  current?: boolean;
}) {
  return (
    <li
      data-testid={testId}
      data-state={state}
      data-landed={landed ? "true" : undefined}
      data-current={current ? "true" : undefined}
      aria-current={current ? "true" : undefined}
      className={`${SLOT_RULE[state]} ${landed ? "card-lands" : ""} ${
        current ? "bg-ink/5 outline-2 -outline-offset-2 outline-ink" : ""
      } ${className} flex ${
        nowrap ? "flex-nowrap" : "flex-wrap"
      } items-baseline justify-between gap-x-4 gap-y-1 px-3 ${state === "waiting" ? "py-2" : "py-3"}`}
    >
      {children}
    </li>
  );
}

/**
 * A route out of the current board, drawn as one of its slots.
 *
 * The destination gets the whole row. Keeping the title, explanation and verb
 * here stops lobby and season doors from inventing different type and targets.
 */
export function Door({
  href,
  title,
  description,
  action,
  testId,
  state = "filled",
  actionTone = "ink",
  block = false,
}: {
  href: string;
  title: string;
  description: string;
  action: string;
  testId?: string;
  state?: SlotState;
  actionTone?: "ink" | "live";
  /**
   * Draw this door as a card block rather than as a ruled row.
   *
   * A door is a *destination*, which is a subject rather than an entry in a
   * ledger — so a run of them is the clearest case in the app for the Phase 10
   * material, and the reason the port lives here rather than in a new
   * component. The two renderings share this body deliberately: a door that
   * looked different depending on which surface built it is how the lobby and
   * the season pages drifted apart before this component existed.
   *
   * The Link's negative margins work unchanged because a card block's padding
   * is 0.75rem, the same as a slot's `px-3 py-3`.
   */
  block?: boolean;
}) {
  const body = (
    <Link
      href={href}
      data-testid={testId}
      className={`-mx-3 -my-3 flex min-h-11 flex-1 ${
        block ? "flex-col gap-2" : "flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
      } px-3 py-3 transition-colors hover:bg-ink/5 active:bg-ink/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-live`}
    >
      <span className="flex min-w-0 flex-col gap-1">
        <CardName>{title}</CardName>
        <span className="min-w-0 text-sm break-words text-ink-soft">
          {description}
        </span>
      </span>
      <span
        className={`shrink-0 text-sm font-semibold ${
          actionTone === "live" ? "text-live" : "text-ink"
        }`}
      >
        {action} &rarr;
      </span>
    </Link>
  );

  // `state` maps onto the block's own material the way it maps onto a row's
  // rule: "live" is the marker at double weight, everything else is the resting
  // border. A door is never `transit` or `correction`, so those collapse here
  // rather than inventing two more block materials nothing would render.
  return block ? (
    <CardBlock state={state === "live" ? "live" : "filled"}>
      {body}
    </CardBlock>
  ) : (
    <Slot state={state}>{body}</Slot>
  );
}

export function Slots({
  children,
  testId,
  label,
}: {
  children: ReactNode;
  testId?: string;
  /**
   * An accessible name for the run.
   *
   * Added in 3.4a's critique, which found the cheat sheet rendering its three
   * tier runs as three *unnamed* sibling lists — "list, 4 items" three times,
   * where the tier is the entire point of the structure. The visible caption
   * was a `<p>` outside the `<ul>` with nothing wiring the two together.
   *
   * It is a prop rather than something each caller hand-rolls because this
   * component is the only place that knows it renders a `<ul>`: a caller
   * adding `aria-labelledby` from outside has to know that, and half of them
   * will not.
   */
  label?: string;
}) {
  // The frame closes the run the way a board's bottom rail does, at the heavier
  // of the two rule weights.
  return (
    <ul
      aria-label={label}
      data-testid={testId}
      // Stated, not inherited. Tailwind's preflight sets `list-style: none` and
      // this is a flex column, and Safari + VoiceOver drop the list/listitem
      // roles from a `<ul>` styled that way — so on an iPhone, which is what
      // draft night is, "how many are there and which one am I on" stopped
      // being answerable. Costs nothing on every other engine.
      role="list"
      className="flex flex-col border-b border-rule-strong"
    >
      {children}
    </ul>
  );
}

/**
 * The name written on a card, in marker caps.
 *
 * `scale="slot"` is one step down, for the board's 7.5rem columns — the same
 * caps and the same 0.06em card-name tracking at body-small's size, because a
 * player in a slot on the board is still a name on a card and should not be
 * a bespoke class string. It exists because a full-size card name cannot write
 * "Valančiūnas" inside a board column, and a truncated name is not a name.
 */
export function CardName({
  children,
  scale = "card",
}: {
  children: ReactNode;
  scale?: "card" | "slot";
}) {
  return (
    <span
      className={`${scale === "slot" ? "text-sm" : "text-base"} min-w-0 break-words font-semibold uppercase tracking-[0.06em]`}
    >
      {children}
    </span>
  );
}

/**
 * A patch's three parts, and why the border is 80% rather than 55%.
 *
 * The border separates the 10% wash inside it from the stock outside, so it has
 * to clear the 3:1 boundary floor against **both** neighbours, and the wash side
 * is the binding one. Measured with gamma compositing: `/55` was 2.22–2.26:1
 * against stock and worse against the wash; `/80` is 3.05–3.11:1 against the
 * wash and higher against stock. Still inside the 35–80% range DESIGN.md
 * declares — this settles the border half of its open question 7 rather than
 * moving the system.
 */
/**
 * The patch carries **its own field**, opaque, rather than tinting whatever is
 * behind it.
 *
 * A 10% alpha background made the letter's contrast depend on the row it
 * happened to sit in. On stock that is 4.54–4.64:1; on the live blush of an
 * armed pool row it composites to **4.10–4.18:1**, under the 4.5 floor —
 * measured in a browser by 3.4a's critique. `pick-form.tsx` reasons carefully
 * about `ink-faint` (4.37) and the Pick label (4.15) on that same blush and
 * dodges both; the patch was never considered, and it is the one element that
 * exists to be the colour-blind fallback for position.
 *
 * `color-mix(…, var(--color-stock))` pre-composites the same tint against the
 * ground once, so the patch reads identically in every state — which is what a
 * patch *is*: a thing laid on the board, not a tint of the board. The border
 * stays an alpha because it is a boundary and is measured against both sides.
 *
 * `tokens.test.ts` reads this map and fails if the alpha comes back; it cannot
 * be caught by arithmetic over `globals.css`, because the difference is here.
 */
const PATCH: Record<"G" | "F" | "C", string> = {
  G: "text-pos-g border-pos-g/80 bg-[color-mix(in_oklab,var(--color-pos-g)_10%,var(--color-stock))]",
  F: "text-pos-f border-pos-f/80 bg-[color-mix(in_oklab,var(--color-pos-f)_10%,var(--color-stock))]",
  C: "text-pos-c border-pos-c/80 bg-[color-mix(in_oklab,var(--color-pos-c)_10%,var(--color-stock))]",
};

/**
 * A twill position patch. The letter is always present: colour never carries
 * position on its own, for colour-blind readers and for a photocopied sheet.
 */
export function PositionPatch({
  position,
  count,
  label,
}: {
  position: "G" | "F" | "C";
  count?: number | string;
  label?: string;
}) {
  return (
    <span
      // A label needs a role: a bare span with aria-label is prohibited
      // (axe aria-prohibited-attr). `img` is the right fit for a badge whose
      // visible letters are decorative once the label names the need.
      role={label ? "img" : undefined}
      aria-label={label}
      className={`${PATCH[position]} inline-flex items-baseline gap-1 rounded-md border px-1.5 py-0.5 text-xs font-bold`}
    >
      {count === undefined ? null : (
        <span aria-hidden={label ? "true" : undefined}>{count}</span>
      )}
      <span aria-hidden={label ? "true" : undefined}>{position}</span>
    </span>
  );
}

/** A field on the sheet. Label above, rule under: a form on card stock. */
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      {/* A field label sits under a Bank label, so the two must differ — but
          downward, and never by contrast. Semibold at tight tracking made
          "LEAGUE NAME" outweigh its own heading "START A LEAGUE"; making it
          fainter (the first attempt) put it at 2.96:1. So: same ink, lighter
          weight, tighter tracking than the Bank's 0.14em. */}
      <span className="text-sm font-medium text-ink-soft">
        {label}
      </span>
      {children}
    </label>
  );
}

/** 44px minimum: draft night is one-handed, on a phone (PRODUCT.md). */
/**
 * A field on card stock: a ruled line to write on.
 *
 * `/50`, not `/30`. DESIGN.md's own words are that the ruled line **is** the
 * input — it is the entire affordance, since there is no box, no fill and no
 * radius — so it is a boundary that means something and takes the 3:1 floor.
 * Measured with gamma compositing, `ink/30` was **1.87:1**, the lowest boundary
 * in the app; `/50` is 3.10:1. The same value the buttons moved to, for the
 * same reason.
 */
export const inputStyles =
  "min-h-11 w-full rounded-lg border border-rule bg-stock px-3 py-2 text-base " +
  "placeholder:text-ink-faint focus:border-live focus:outline-2 focus:outline-offset-0 focus:outline-live/40";

/**
 * A filter, in the board's own material — slice 3.3, and the answer to
 * DESIGN.md's open question 3.
 *
 * The system had two focus idioms and no rule about which a new control type
 * should follow. The rule this settles on is **the element, not the role**: a
 * `<button>` takes the 2px marker outline at `focus-visible`, an `<input>` or
 * `<select>` turns its bottom rule marker red at `focus`. Both were already
 * shipped and both pass; the only thing missing was saying which is which.
 *
 * So a filter is a **button**, never a checkbox — which also keeps its state
 * where this system always puts it: in the control's own rule. Off is the
 * dashed waiting rule, on is a 2px solid ink rule. No chip, no pill, no
 * coloured dot, because the Material-Carries-State rule forbids exactly that.
 * Ink rather than marker, because a filter is not the one act on this surface
 * and must not compete with the pick that is.
 */
export function FilterToggle({
  pressed,
  onPressedChange,
  children,
  testId,
}: {
  pressed: boolean;
  onPressedChange: (next: boolean) => void;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      // `flex items-end pb-1.5` because the state is the rule *under the
      // label*, and `min-h-11` alone centred the label in a 44px box — leaving
      // the dashed rule sitting 18px below the word it belongs to, reading as a
      // stray tick rather than as the control's state. The target stays 44px.
      //
      // `min-w-11` because the rule DESIGN.md wrote was `min-h-11`, i.e. height
      // only, and a single-letter toggle fell straight through it: G, F and C
      // measured 24.5–26.5px wide. That clears WCAG 2.2 AA's 24px and fails
      // both AAA and this project's own written 44px.
      className={`flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-live ${
        pressed
          ? "border-ink bg-ink text-stock"
          : "border-rule text-ink-soft hover:border-ink-soft hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * A `<select>` on card stock. The same ruled line as `inputStyles`, and
 * therefore the same focus idiom — it holds a value, and it is an input
 * element.
 *
 * `appearance-none`, because a native select's own chrome is the one place a
 * rounded corner and a gradient would arrive in this app without anybody
 * choosing them.
 */
export const selectStyles =
  "min-h-11 w-full appearance-none rounded-lg border border-rule bg-stock px-3 py-2 " +
  "text-base focus:border-live focus:outline-2 focus:outline-offset-0 focus:outline-live/40";

/**
 * A correction on the board — struck in ink, not in marker.
 *
 * The marker means one thing only, who is on the clock, so an error that
 * borrowed it made a failure and an invite code render identically.
 */
export function Correction({
  children,
  testId,
}: {
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      role="alert"
      className="flex flex-col gap-1 rounded-lg border border-loss/60 bg-loss/8 px-3.5 py-3"
    >
      <span className="text-sm font-semibold text-loss">Needs attention</span>
      <p className="text-sm text-ink">{children}</p>
    </div>
  );
}

/**
 * The board itself, drawn at plan scale: 13 draft rounds down, one column per
 * slot across. It carries no data — it is a depiction of the board a league
 * fills, which is why it is hidden from assistive tech rather than described.
 *
 * It exists because the thesis of this app is "the app is the draft board", and
 * a surface that shows none of it is a claim without a demonstration.
 */
export function BoardPlan({
  slots = 12,
  rounds = 13,
  caption,
}: {
  slots?: number;
  rounds?: number;
  caption?: string;
}) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <p className="slot-label">The board</p>
        <p className="slot-label">
          {caption ?? `${rounds} rounds × ${slots} slots`}
        </p>
      </div>
      {/* Round numbers down the left edge: without them this is a texture, and
          the point is that it is legibly thirteen rounds deep. */}
      <div className="flex flex-col border-t border-rule-strong">
        {Array.from({ length: rounds }, (_, round) => (
          <div key={round} className="flex items-stretch gap-2">
            <span className="stat w-6 shrink-0 pt-0.5 text-right text-slot text-ink-faint">
              {round + 1}
            </span>
            <div
              className="grid flex-1 border-l border-rule-strong"
              style={{
                gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: slots }, (_, slot) => (
                <div
                  key={slot}
                  className={
                    round === rounds - 1
                      ? "h-5 border-r border-b border-dashed border-rule border-b-rule-strong [border-bottom-style:solid] sm:h-6"
                      : "h-5 border-r border-b border-dashed border-rule sm:h-6"
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* `SunIcon` and `MoonIcon` stood here for the ground switch and went with it in
 * Phase 10, and `BackArrow` went with the back links in 11.1. The recipe they
 * established survives in DESIGN.md and in `nav-icons.tsx`: draw on 16 units
 * and render at 18px so the stroke lands a shade over 1px. */
