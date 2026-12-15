import { describe, expect, it } from "vitest";

import { readInSlices } from "./in-slices";

describe("readInSlices", () => {
  it("asks for fifty ids a read and returns every row", async () => {
    const ids = Array.from({ length: 118 }, (_, index) => `p${index}`);
    const asked: number[] = [];
    const rows = await readInSlices(ids, async (slice) => {
      asked.push(slice.length);
      return slice.map((id) => ({ id }));
    });
    expect(asked).toEqual([50, 50, 18]);
    expect(rows.map((row) => row.id)).toEqual(ids);
  });

  it("makes no read for no ids", async () => {
    let reads = 0;
    expect(await readInSlices([], async () => (reads += 1, []))).toEqual([]);
    expect(reads).toBe(0);
  });
});
