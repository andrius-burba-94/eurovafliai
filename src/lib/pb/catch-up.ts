import type PocketBase from "pocketbase";

import type { LiveTopic } from "./use-live";

/**
 * A write stamped shortly before the render started may still have been
 * invisible to its reads; anything inside this margin costs one refresh, which
 * is the old behaviour, never a miss.
 */
const MARGIN_MS = 3_000;

/** The topic's own filter, narrowed to rows written since the render started. */
export function changedSinceFilter(topic: LiveTopic, renderedAt: string): string | null {
  const started = Date.parse(renderedAt);
  if (!Number.isFinite(started)) return null;
  const since = new Date(started - MARGIN_MS).toISOString().replace("T", " ");
  return [topic.topic === "*" ? null : `id = '${topic.topic}'`, topic.filter ? `(${topic.filter})` : null, `updated >= '${since}'`]
    .filter(Boolean)
    .join(" && ");
}

/**
 * Has anything a surface listens to been written since its page was rendered?
 * Every collection a refreshing surface subscribes to stamps `updated` on each
 * write. A deletion stamps nothing, which is why the draft room, where a
 * rollback deletes picks, does not ask.
 */
export async function changedSince(pb: Pick<PocketBase, "collection">, topics: readonly LiveTopic[], renderedAt: string): Promise<boolean> {
  const filters = topics.map((topic) => ({ topic, filter: changedSinceFilter(topic, renderedAt) }));
  if (filters.some(({ filter }) => filter === null)) return true;
  const found = await Promise.all(
    filters.map(({ topic, filter }) => pb.collection(topic.collection).getList(1, 1, { filter: filter!, fields: "id", requestKey: null })),
  );
  return found.some((page) => page.items.length > 0);
}

/**
 * Whether a connect has to refresh the page. Realtime does not replay, so a
 * connect always used to refresh. The first connect after a render need only
 * do so when something changed since that render, which on a quiet page saves
 * rendering it twice on every visit. A reconnect, or a surface that cannot say
 * when it was rendered, still refreshes every time.
 */
export function connectCatchUp(request: () => void) {
  let renderedAt: string | undefined;
  let fresh = false;
  return {
    rendered(at: string | undefined) {
      if (!at || at === renderedAt) return;
      renderedAt = at;
      fresh = true;
    },
    connected(changed: (since: string) => Promise<boolean>) {
      const since = fresh ? renderedAt : undefined;
      fresh = false;
      if (!since) return request();
      void changed(since).then((yes) => {
        if (yes) request();
      }, request);
    },
  };
}
