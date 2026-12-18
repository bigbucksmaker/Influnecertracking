export type Tier = {
  name: string;
  fee: number;
  repost: number;
  min: number;
  max: number;
  aim: number;
  high?: number;
};
export type Policy = {
  margins: { min: number; max: number; initial: number };
  tiers: Tier[];
  signals: Record<string, string>;
  hardware: string[];
  shared: string[];
  agreements?: (Bundle & { vendor: string })[];
};
export type Creator = {
  handle: string;
  rate: number | null;
  tags: string[];
  engagement: number;
  thin: boolean;
};
export type Decision = {
  handle: string;
  category: string;
  verdict: string;
  reason: string;
  note: string;
  reviewer: string;
  planId: string;
};
export type Bundle = { handles: string[]; rate: number };
export type PickRow = { handle: string; reason: string; score: number };
export type Deal = { members: PickRow[]; rate: number; shared: boolean };
export type Snapshot = {
  client: string;
  domain: string;
  category: string;
  tier: Tier;
  margin: number;
  other: number;
  deals: Deal[];
};
export const categories = ["Hardware", "Frontier AI", "Software", "Other"];
export const reasons = [
  "Audience quality",
  "Influential followers",
  "Value",
  "Product fit",
  "Traction",
  "Bundle economics",
  "Rate changed",
  "Other",
];
export function budget(t: Tier, margin: number, other: number) {
  return Math.floor((t.fee * (100 - margin)) / 100) - t.repost - other;
}
export function rank(
  creators: Creator[],
  policy: Policy,
  category: string,
  tags: string[],
  decisions: Decision[],
  bundles: Bundle[],
) {
  const byName = new Map(creators.map((c) => [c.handle, c]));
  const grouped = new Set<string>();
  const result: Deal[] = [];
  function score(c: Creator): PickRow {
    const hits = c.tags.filter((t) => tags.includes(t));
    const prior = Object.hasOwn(policy.signals, c.handle)
      ? policy.signals[c.handle]
      : "";
    const hw = category === "Hardware" && policy.hardware.includes(c.handle);
    const votes = decisions.filter(
      (v) =>
        v.handle === c.handle &&
        v.category === category &&
        v.verdict !== "neutral",
    );
    const net = votes.reduce((s, v) => s + (v.verdict === "keep" ? 1 : -1), 0);
    const evidence = [
      prior,
      hw ? "Previous hardware lists" : "",
      hits.join(", "),
      votes.length
        ? `Team ${net > 0 ? "+" : ""}${net}: ${votes[0].reason}`
        : "",
      c.thin ? "Thin data" : `Median engagement ${c.engagement}`,
    ];
    return {
      handle: c.handle,
      reason: evidence.filter(Boolean).join(" / ").slice(0, 300),
      score:
        Math.min(24, hits.length * 12) +
        (prior ? 18 : 0) +
        (hw ? 10 : 0) +
        Math.max(-20, Math.min(20, net * 5)) +
        (c.thin ? 0 : Math.min(12, Math.log2(1 + Math.max(0, c.engagement)))),
    };
  }
  for (const b of bundles) {
    if (
      !Number.isSafeInteger(b.rate) ||
      b.rate <= 0 ||
      b.rate > 1000000 ||
      b.handles.length < 2
    )
      throw Error(
        "Enter a positive whole dollar fee and at least two handles per agreement.",
      );
    const members = b.handles.map((h) => {
      const c = byName.get(h);
      if (!c || grouped.has(h))
        throw Error(`Unknown or repeated bundle member: ${h}`);
      grouped.add(h);
      return score(c);
    });
    result.push({ members, rate: b.rate, shared: true });
  }
  for (const c of creators)
    if (
      !grouped.has(c.handle) &&
      !policy.shared.includes(c.handle) &&
      c.rate &&
      c.rate > 0
    )
      result.push({ members: [score(c)], rate: c.rate, shared: false });
  return result;
}
export function allocate(deals: Deal[], t: Tier, room: number) {
  // Bounded beam by seat count. Keep both high quality and low cost states.
  type State = { cost: number; points: number; items: Deal[] };
  const states: State[][] = Array.from({ length: t.aim + 1 }, () => []);
  states[0] = [{ cost: 0, points: 0, items: [] }];
  for (const d of deals) {
    const n = d.members.length;
    const points = d.members.reduce((s, x) => s + x.score, 0);
    for (let k = t.aim; k >= n; k--) {
      const next = states[k - n]
        .filter((x) => x.cost + d.rate <= room)
        .map((x) => ({
          cost: x.cost + d.rate,
          points: x.points + points,
          items: [...x.items, d],
        }));
      if (!next.length) continue;
      const all = states[k]
        .concat(next)
        .sort((a, b) => a.cost - b.cost || b.points - a.points);
      let best = -Infinity;
      const front = all.filter((x) => {
        if (x.points <= best) return false;
        best = x.points;
        return true;
      });
      states[k] =
        front.length <= 12
          ? front
          : Array.from(
              { length: 12 },
              (_, i) => front[Math.round((i * (front.length - 1)) / 11)],
            );
    }
  }
  const options = states.reverse().find((x) => x.length)!;
  return options[options.length - 1].items;
}
