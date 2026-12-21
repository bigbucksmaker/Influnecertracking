// X counters are post-wide. Discovery is session-specific; overlaps must be deduplicated.
export function sessions<
  T extends { post: { id: string }; status: string; startedAt: string },
>(rows: T[]) {
  const byPost = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.post.id;
    const group = byPost.get(id) ?? [];
    group.push(row);
    byPost.set(id, group);
  }
  return Array.from(byPost.values(), (g) =>
    g.sort(
      (a, b) =>
        Number(b.status === "live") - Number(a.status === "live") ||
        Date.parse(b.startedAt) - Date.parse(a.startedAt),
    ),
  ).sort((a, b) => Date.parse(b[0].startedAt) - Date.parse(a[0].startedAt));
}
export function uniqueByPost(
  rows: { trackerId: string; tweetId: string }[],
  posts: Map<string, string>,
) {
  const sets = new Map<string, Set<string>>();
  for (const row of rows) {
    const id = posts.get(row.trackerId);
    if (!id) continue;
    const set = sets.get(id) ?? new Set<string>();
    set.add(row.tweetId);
    sets.set(id, set);
  }
  return new Map(Array.from(sets, ([id, ids]) => [id, ids.size] as const));
}
export function evidence(
  snaps: { capturedAt: Date; viewCount: number }[],
  intervalSec: number,
) {
  let closest = 0,
    span = 0,
    peak: number | null = null,
    at: string | null = null;
  for (let i = 1; i < snaps.length; i++) {
    const prev = snaps[i - 1],
      cur = snaps[i];
    const ms = +cur.capturedAt - +prev.capturedAt,
      delta = cur.viewCount - prev.viewCount;
    if (ms <= 0 || ms > Math.max(120000, 2000 * intervalSec) || delta < 0)
      continue;
    closest++;
    span += ms;
    const rate = (delta * 60000) / ms;
    if (peak === null || rate > peak) {
      peak = rate;
      at = cur.capturedAt.toISOString();
    }
  }
  const elapsed =
    snaps.length > 1
      ? +snaps[snaps.length - 1].capturedAt - +snaps[0].capturedAt
      : 0;
  return {
    intervalSec,
    readings: snaps.length,
    closeIntervals: closest,
    coverage: elapsed > 0 ? span / elapsed : 0,
    peak: peak === null ? null : Math.round(peak),
    at,
  };
}
