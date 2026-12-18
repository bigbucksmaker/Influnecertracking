import type { Deal, PriorRoster } from "./studio";

// Compare with independence within similarly sized rosters, not against all
// possible pairs. No post outcomes, prices or conversion claims enter this model.
export function pairModel(history: PriorRoster[]) {
  const lists = history.map((r) => {
    const entries = Object.entries(r.members);
    return {
      title: r.title,
      client: r.client.trim().toLowerCase(),
      band: entries.length < 25 ? 0 : entries.length < 50 ? 1 : 2,
      handles: new Set(
        entries
          .filter(([, s]) => s === "posted" || s === "paid")
          .map(([h]) => h),
      ),
    };
  });
  const totals = [0, 0, 0],
    counts = new Map<string, number[]>();
  for (const l of lists) {
    totals[l.band]++;
    for (const h of l.handles) {
      const c = counts.get(h) ?? [0, 0, 0];
      c[l.band]++;
      counts.set(h, c);
    }
  }
  function pair(a: string, b: string) {
    if (a === b) return null;
    const ca = counts.get(a),
      cb = counts.get(b);
    if (!ca || !cb) return null;
    const expected = totals.reduce(
      (s, n, i) => s + (n ? (ca[i] * cb[i]) / n : 0),
      0,
    );
    const matches = lists.filter((l) => l.handles.has(a) && l.handles.has(b));
    const clients = new Set(matches.map((l) => l.client)).size;
    const observed = matches.length;
    // Shrink rare coincidences, require replication across clients and an
    // appreciable difference from how often popular names meet by chance.
    const strength =
      (((observed - expected) / (expected + 3)) * clients) / (clients + 3);
    return {
      a,
      b,
      observed,
      expected,
      clients,
      strength,
      titles: matches.map((l) => l.title),
      qualifies:
        clients >= 3 &&
        observed >= 4 &&
        observed - expected >= 1.5 &&
        strength >= 0.12,
    };
  }
  function links(handle: string, anchors: Set<string>) {
    const hits = [];
    for (const a of anchors) {
      const p = pair(a, handle);
      if (p?.qualifies) hits.push(p);
    }
    return hits.sort(
      (a, b) => b.strength - a.strength || a.a.localeCompare(b.a),
    );
  }
  return { pair, links };
}
export type LinkEvidence = NonNullable<
  ReturnType<ReturnType<typeof pairModel>["pair"]>
>;
export function bonus(links: LinkEvidence[]) {
  return Math.min(
    9,
    links.slice(0, 3).reduce((s, p, i) => s + (8 * p.strength) / (i + 1), 0),
  );
}
export function recommendations(
  model: ReturnType<typeof pairModel>,
  pool: Deal[],
  chosen: Deal[],
) {
  const anchors = new Set(
    chosen.flatMap((d) => d.members.map((m) => m.handle)),
  );
  const results = [];
  for (const d of pool) {
    if (d.shared || d.members.length !== 1 || anchors.has(d.members[0].handle))
      continue;
    const m = d.members[0],
      links = model.links(m.handle, anchors);
    if (links.length)
      results.push({ deal: d, links, score: m.score + bonus(links) });
  }
  return results.sort((a, b) => b.score - a.score || a.deal.rate - b.deal.rate);
}
export function change(
  chosen: Deal[],
  candidate: Deal,
  remove: string,
  room: number,
  limit: number,
) {
  if (
    candidate.shared ||
    candidate.members.length !== 1 ||
    chosen.some((d) =>
      d.members.some((m) => m.handle === candidate.members[0].handle),
    )
  )
    return null;
  const next = chosen.filter(
    (d) =>
      !remove ||
      d.shared ||
      d.members.length !== 1 ||
      d.members[0].handle !== remove,
  );
  if (remove && next.length === chosen.length) return null;
  next.push(candidate);
  if (
    next.reduce((s, d) => s + d.rate, 0) > room ||
    next.reduce((s, d) => s + d.members.length, 0) > limit
  )
    return null;
  return next;
}
