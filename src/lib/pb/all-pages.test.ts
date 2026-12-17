import type { RecordService } from "pocketbase";
import { describe, expect, it } from "vitest";

import { fakePb } from "../../../tests/unit/helpers/fake-pb";

import { readAllPages } from "./all-pages";

function season(rows: number) {
  return fakePb({
    data: {
      player_game_stats: Array.from({ length: rows }, (_, index) => ({
        id: `s${String(index).padStart(14, "0")}`, season: index % 5 === 0 ? "E2025" : "E2026", round: 1 + (index % 17),
      })),
    },
  });
}

describe("readAllPages", () => {
  it("returns every matching row across pages, once each", async () => {
    const pb = season(3500);
    const rows = await readAllPages<{ id: string; season: string }>(pb.client.collection("player_game_stats"), { filter: `season = "E2026"` }, 1000);
    expect(rows).toHaveLength(2800);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2800);
    expect(rows.every((row) => row.season === "E2026")).toBe(true);
  });

  it("asks for every page before any of them answers", async () => {
    const asked: number[] = [];
    let answered = 0;
    const service = {
      getList: async (page: number, perPage: number) => {
        if (perPage === 1) return { page, perPage, totalItems: 2500, totalPages: 2500, items: [] };
        asked.push(answered);
        await Promise.resolve();
        answered += 1;
        return { page, perPage, totalItems: 2500, totalPages: 3, items: [page] };
      },
    } as unknown as Pick<RecordService, "getList">;
    expect(await readAllPages<number>(service, {}, 1000)).toEqual([1, 2, 3]);
    expect(asked).toEqual([0, 0, 0]);
  });

  it("makes one count read and no page read when nothing matches", async () => {
    const pb = season(10);
    expect(await readAllPages(pb.client.collection("player_game_stats"), { filter: `season = "E2030"` })).toEqual([]);
  });
});
