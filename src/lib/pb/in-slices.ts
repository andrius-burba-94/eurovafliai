/**
 * PocketBase answers 400 to a filter longer than about 3,500 characters: some
 * 110 ids spelled `player = '…' || …`. A read keyed by a list that grows with a
 * league's history or a season goes through here, fifty ids a request.
 */
const IDS_PER_READ = 50;

export async function readInSlices<T>(ids: readonly string[], read: (slice: readonly string[]) => Promise<T[]>): Promise<T[]> {
  const slices: (readonly string[])[] = [];
  for (let at = 0; at < ids.length; at += IDS_PER_READ) slices.push(ids.slice(at, at + IDS_PER_READ));
  return (await Promise.all(slices.map(read))).flat();
}
