import { describe, expect, it } from "vitest";

import { FORMATIONS, type LineupRole, type LineupTemplate } from "./lineup";
import { optimizeLineup, type Optimization, type OptimizationPlayer } from "./optimize";

/**
 * The optimizer as it was before candidates were scored first (December
 * 2026), kept verbatim as the reference: the faster one must give the same
 * roles, formation and score for every squad, ties included.
 */
function referenceCombinations<T>(items: readonly T[], count: number): T[][] {
  if (count === 0) return [[]];
  if (items.length < count) return [];
  const out: T[][] = [];
  for (let index = 0; index <= items.length - count; index += 1) {
    for (const tail of referenceCombinations(items.slice(index + 1), count - 1)) out.push([items[index]!, ...tail]);
  }
  return out;
}
const referenceValue = (player: OptimizationPlayer) => player.estimateTenths ?? 0;
const referenceSignature = (roles: Readonly<Record<string, LineupRole>>) =>
  Object.entries(roles).sort(([a], [b]) => a.localeCompare(b)).map(([id, role]) => `${id}:${role}`).join("|");
function referenceOptimize(players: readonly OptimizationPlayer[], template: LineupTemplate): Optimization | null {
  if (template.starters !== 5) return null;
  const sorted = [...players].sort((a, b) => a.id.localeCompare(b.id));
  let best: { result: Optimization; retained: number; signature: string } | null = null;
  for (const shape of FORMATIONS) {
    const [guards, forwards, centers] = shape.map((needed, index) =>
      referenceCombinations(sorted.filter((player) => player.position === (["G", "F", "C"] as const)[index]), needed),
    );
    for (const g of guards!) for (const f of forwards!) for (const c of centers!) {
      const starters = [...g, ...f, ...c];
      const startingIds = new Set(starters.map((player) => player.id));
      const remaining = sorted.filter((player) => !startingIds.has(player.id));
      const captain = [...starters].sort((a, b) => referenceValue(b) - referenceValue(a) || Number(b.currentRole === "captain") - Number(a.currentRole === "captain") || a.id.localeCompare(b.id))[0]!;
      const sixth = [...remaining].sort((a, b) => referenceValue(b) - referenceValue(a) || Number(b.currentRole === "sixth") - Number(a.currentRole === "sixth") || a.id.localeCompare(b.id))[0];
      const afterSixth = remaining.filter((player) => player.id !== sixth?.id);
      const bench = [...afterSixth].sort((a, b) => referenceValue(b) - referenceValue(a) || Number(b.currentRole === "bench") - Number(a.currentRole === "bench") || a.id.localeCompare(b.id)).slice(0, template.bench);
      const benchIds = new Set(bench.map((player) => player.id));
      const roles: Record<string, LineupRole> = {};
      for (const player of starters) roles[player.id] = player.id === captain.id ? "captain" : "starter";
      if (sixth) roles[sixth.id] = "sixth";
      for (const player of bench) roles[player.id] = "bench";
      for (const player of afterSixth) if (!benchIds.has(player.id)) roles[player.id] = "inactive";
      const scoreHalfTenths = starters.reduce((sum, player) => sum + referenceValue(player) * 2, 0)
        + referenceValue(captain) * 2 + (sixth ? referenceValue(sixth) * 2 : 0)
        + bench.reduce((sum, player) => sum + referenceValue(player), 0);
      const retained = sorted.filter((player) => roles[player.id] === player.currentRole).length;
      const result: Optimization = {
        roles,
        formation: shape.join("-"),
        scoreHalfTenths,
        unknownIds: sorted.filter((player) => player.estimateTenths === null).map((player) => player.id),
      };
      const key = referenceSignature(roles);
      if (!best || scoreHalfTenths > best.result.scoreHalfTenths
        || (scoreHalfTenths === best.result.scoreHalfTenths && retained > best.retained)
        || (scoreHalfTenths === best.result.scoreHalfTenths && retained === best.retained && key < best.signature)) {
        best = { result, retained, signature: key };
      }
    }
  }
  return best?.result ?? null;
}

/** Deterministic, so a failure names a squad that can be replayed. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const ROLES: readonly (LineupRole | null)[] = [null, null, "captain", "starter", "sixth", "bench", "inactive"];

function randomSquad(random: () => number, size: number): OptimizationPlayer[] {
  // Few distinct values, so ties between candidates are common.
  const values = [null, -20, 0, 40, 40, 80, 120, 120, 160, 210];
  return Array.from({ length: size }, (_, index) => ({
    id: `p${String(Math.floor(random() * 1000)).padStart(3, "0")}${index}`,
    position: (["G", "F", "C"] as const)[Math.floor(random() * 3)]!,
    estimateTenths: values[Math.floor(random() * values.length)]!,
    currentRole: ROLES[Math.floor(random() * ROLES.length)]!,
  }));
}

describe("optimizeLineup against the reference", () => {
  it("chooses exactly what the reference chooses, for 1,000 squads with ties, gaps and current roles", () => {
    const random = seeded(20261217);
    const templates: LineupTemplate[] = [
      { starters: 5, sixth: 1, bench: 4, inactive: 3 },
      { starters: 5, sixth: 1, bench: 2, inactive: 0 },
      { starters: 5, sixth: 1, bench: 0, inactive: 0 },
    ];
    let compared = 0;
    for (let index = 0; index < 1000; index += 1) {
      const squad = randomSquad(random, 8 + Math.floor(random() * 8));
      const template = templates[index % templates.length]!;
      expect(optimizeLineup(squad, template), `squad ${index}`).toEqual(referenceOptimize(squad, template));
      compared += 1;
    }
    expect(compared).toBe(1000);
  }, 30_000);

  it("agrees on a real squad shape: five guards, five forwards, three centers", () => {
    const random = seeded(7);
    for (let index = 0; index < 200; index += 1) {
      const squad = (["G", "G", "G", "G", "G", "F", "F", "F", "F", "F", "C", "C", "C"] as const).map((position, slot) => ({
        id: `s${slot}`,
        position,
        estimateTenths: Math.floor(random() * 6) * 30,
        currentRole: ROLES[Math.floor(random() * ROLES.length)]!,
      }));
      expect(optimizeLineup(squad, { starters: 5, sixth: 1, bench: 4, inactive: 3 })).toEqual(referenceOptimize(squad, { starters: 5, sixth: 1, bench: 4, inactive: 3 }));
    }
  });
});
