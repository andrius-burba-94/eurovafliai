import { describe, expect, it, vi } from "vitest";

import { fakePb } from "../../../tests/unit/helpers/fake-pb";

import { changedSince, changedSinceFilter, connectCatchUp } from "./catch-up";

const RENDERED = "2026-12-15T23:23:12.000Z";

function round17(updated: string) {
  return fakePb({
    data: {
      live_game_snapshots: [
        { id: "a", season: "E2026", round: 17, updated: "2026-12-15 22:10:52.243Z" },
        { id: "b", season: "E2026", round: 16, updated },
      ],
      ai_writeups: [{ id: "w1", league: "l1", round: 17, updated }],
    },
  });
}

const snapshots = { collection: "live_game_snapshots", topic: "*", filter: "season = 'E2026' && round = 17" };

describe("changedSinceFilter", () => {
  it("narrows the topic's own filter to writes from three seconds before the render", () => {
    expect(changedSinceFilter(snapshots, RENDERED)).toBe("(season = 'E2026' && round = 17) && updated >= '2026-12-15 23:23:09.000Z'");
    expect(changedSinceFilter({ collection: "drafts", topic: "d1" }, RENDERED)).toBe("id = 'd1' && updated >= '2026-12-15 23:23:09.000Z'");
  });

  it("refuses a render time it cannot read", () => {
    expect(changedSinceFilter(snapshots, "")).toBeNull();
  });
});

describe("changedSince", () => {
  it("is quiet when nothing the surface listens to was written after the render", async () => {
    expect(await changedSince(round17("2026-12-15 23:30:00.000Z").client, [snapshots], RENDERED)).toBe(false);
  });

  it("finds a write inside the surface's own filter", async () => {
    const pb = round17("2026-12-15 23:30:00.000Z");
    expect(await changedSince(pb.client, [snapshots, { collection: "ai_writeups", topic: "*", filter: "league = 'l1' && round = 17" }], RENDERED)).toBe(true);
  });

  it("counts a write just before the render, inside the margin", async () => {
    const pb = fakePb({ data: { live_game_snapshots: [{ id: "a", season: "E2026", round: 17, updated: "2026-12-15 23:23:10.500Z" }] } });
    expect(await changedSince(pb.client, [snapshots], RENDERED)).toBe(true);
  });

  it("asks to refresh when it cannot tell", async () => {
    expect(await changedSince(round17("").client, [snapshots], "not a time")).toBe(true);
  });
});

describe("connectCatchUp", () => {
  it("refreshes on the first connect only when something changed since the render", async () => {
    const request = vi.fn();
    const gate = connectCatchUp(request);
    gate.rendered(RENDERED);
    gate.connected(async () => false);
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();

    gate.rendered("2026-12-15T23:24:00.000Z");
    gate.connected(async () => true);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  });

  it("always refreshes on a reconnect, and when the check fails", async () => {
    const request = vi.fn();
    const gate = connectCatchUp(request);
    gate.rendered(RENDERED);
    gate.connected(async () => {
      throw new Error("offline");
    });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    const changed = vi.fn(async () => false);
    gate.connected(changed);
    expect(request).toHaveBeenCalledTimes(2);
    expect(changed).not.toHaveBeenCalled();
  });

  it("always refreshes a surface that does not say when it was rendered", () => {
    const request = vi.fn();
    connectCatchUp(request).connected(async () => false);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
