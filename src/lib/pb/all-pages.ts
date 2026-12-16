import type { RecordService } from "pocketbase";

type ListOptions = { filter?: string; fields?: string; sort?: string };

/**
 * Every row a filter matches, with its pages requested side by side. The SDK's
 * `getFullList` asks for each page only after the previous one arrives, so a
 * season's box scores (four pages of a thousand by mid-December, and growing)
 * took about 0.6 s on Stats and My Team where one page takes about 0.15 s.
 *
 * One count first, then every page at once. Sorted by id unless the caller
 * sorts, so the pages of one read cut the same ordering.
 */
export async function readAllPages<T>(service: Pick<RecordService, "getList">, options: ListOptions, perPage = 1000): Promise<T[]> {
  const sort = options.sort ?? "id";
  const { totalItems } = await service.getList(1, 1, { filter: options.filter, fields: "id", requestKey: null });
  const pages = Math.ceil(totalItems / perPage);
  const results = await Promise.all(
    Array.from({ length: pages }, (_, index) => service.getList<T>(index + 1, perPage, { ...options, sort, requestKey: null })),
  );
  return results.flatMap((page) => page.items);
}
