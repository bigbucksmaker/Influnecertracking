import type { RawPostMetrics } from "./provider/types";
export function eligibleHistory(
  posts: RawPostMetrics[],
  id: string | undefined,
  handle: string,
  since: number,
  until: number,
  seen: Set<string>,
) {
  return posts.filter((p) => {
    const t = p.postedAt.getTime();
    const same =
      id && p.authorUserId
        ? p.authorUserId === id
        : p.authorUsername?.toLowerCase() === handle.toLowerCase();
    if (
      !same ||
      !p.tweetId ||
      p.isRetweet ||
      !Number.isFinite(t) ||
      t < since ||
      t > until ||
      seen.has(p.tweetId)
    )
      return false;
    seen.add(p.tweetId);
    return true;
  });
}
export function nextPage(
  more: boolean | undefined,
  next: string | null | undefined,
  cursors: Set<string>,
  remaining: number,
) {
  if (more === false) return null;
  if (!next || !next.trim() || cursors.has(next) || remaining <= 0)
    throw Error(
      "History incomplete: missing or repeated cursor, or page limit reached.",
    );
  cursors.add(next);
  return next;
}
export function transientSearchError(e: unknown) {
  return (
    e instanceof Error &&
    "status" in e &&
    typeof e.status === "number" &&
    e.status >= 500 &&
    e.status <= 599
  );
}
