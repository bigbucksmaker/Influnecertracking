export type PriorRoster = {
  date?: string;
  title: string;
  client: string;
  category: string;
  members: Record<string, string>;
};
export type Context = { client: string; aim: number; reference?: string };
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Use bounded evidence, never an estimate of views or a guarantee of quality.
export function historyModel(
  history: PriorRoster[],
  category: string,
  ctx: Context,
) {
  const name = normalize(ctx.client);
  const latest = Math.max(
    0,
    ...history.map((r) => (r.date ? Date.parse(r.date) : 0)),
  );
  const sources = history
    .map((r) => {
      const size = Object.keys(r.members).length;
      const brand = normalize(r.client);
      const repeat =
        brand === name || (brand.length >= 5 && name.startsWith(brand));
      const similar = category !== "Other" && category === r.category;
      const recent = r.date
        ? Math.pow(0.5, (latest - Date.parse(r.date)) / 86400000 / 45)
        : 0.35;
      const weight =
        (0.4 + recent * 1.6) *
          (0.45 +
            (0.55 * Math.min(size, ctx.aim)) / Math.max(1, size, ctx.aim)) *
          (1 + (similar ? 0.4 : 0) + (repeat ? 3 : 0)) +
        (r.title === ctx.reference ? 9 : 0);
      return { r, weight, brand, size };
    })
    .sort((a, b) => b.weight - a.weight);
  const mass = sources.reduce((a, s) => a + s.weight, 0);
  function evidence(handle: string) {
    const brands = new Set<string>();
    let posted = 0,
      paid = 0,
      total = 0,
      weighted = 0,
      shared = 0,
      reference = false;
    const examples: string[] = [];
    for (const { r, weight, brand } of sources) {
      if (!Object.hasOwn(r.members, handle)) continue;
      const status = r.members[handle];
      total++;
      const grouped = status.endsWith("Bundle");
      if (grouped) shared++;
      const didPost = status.startsWith("posted");
      const didPay = status.startsWith("paid");
      if (didPost) posted++;
      if (didPay) paid++;
      if (didPost || didPay) {
        brands.add(brand);
        if (examples.length < 2) examples.push(r.title);
      }
      const strength =
        (didPost
          ? 1
          : didPay
            ? 0.9
            : status.startsWith("unchecked")
              ? 0.2
              : 0.3) * (grouped ? 0.82 : 1);
      if (ctx.reference === r.title && (didPost || didPay)) reference = true;
      weighted += weight * strength;
    }
    const points = mass
      ? (38 * weighted) / (mass + 2) +
        9 * (1 - Math.exp(-brands.size / 6)) +
        (reference ? 6 : 0)
      : 0;
    const summary = total
      ? `${total} lists · ${posted} marked posted · ${paid} paid only${shared ? ` · ${shared} bundled` : ""}${examples.length ? " · " + examples.join(", ") : ""}`
      : "No roster history";
    return {
      points,
      summary,
      total,
      posted,
      paid,
      shared,
      clients: brands.size,
    };
  }
  return { sources, evidence };
}
export type Tier = {
  name: string;
  fee: number;
  repost: number;
  min: number;
  max: number;
  aim: number;
  high?: number;
};
export type Booking = "bundle" | "confirm" | "review" | "unavailable" | number;
export type Policy = {
  booking?: Record<string, Booking>;
  requireApproval?: boolean;
  history?: PriorRoster[];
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
// A positive number approves only the specific solo quote, not future price changes.
export function bookingIssue(
  policy: Policy,
  handles: string[],
  rate: number,
): string {
  const bundle = handles.length > 1;
  const rules = policy.booking;
  const registered = policy.agreements ?? [];
  let matchRequired = !!policy.requireApproval;
  for (const h of handles) {
    const status =
      rules && Object.prototype.hasOwnProperty.call(rules, h)
        ? rules[h]
        : undefined;
    if (status === "review") return `@${h}: agreement under review`;
    if (status === "confirm") return `@${h}: price needs confirmation`;
    if (status === "unavailable") return `@${h}: unavailable`;
    const preset = registered.some((a) => a.handles.includes(h));
    if (!bundle) {
      if (status === "bundle" || preset || policy.shared.includes(h))
        return `@${h}: shared agreement only`;
      if (typeof status === "number" && status !== rate)
        return `@${h}: quote changed`;
      if (status === undefined && policy.requireApproval)
        return `@${h}: not approved`;
    } else if (preset || status === "bundle" || typeof status === "number")
      matchRequired = true;
  }
  if (
    bundle &&
    matchRequired &&
    !registered.some(
      (a) =>
        a.rate === rate &&
        a.handles.length === handles.length &&
        a.handles.every((h) => handles.includes(h)),
    )
  )
    return "Use the complete registered agreement and its current fee.";
  return "";
}
export function rank(
  creators: Creator[],
  policy: Policy,
  category: string,
  tags: string[],
  decisions: Decision[],
  bundles: Bundle[],
  context?: Context,
) {
  const history =
    context && policy.history?.length
      ? historyModel(policy.history, category, context)
      : null;
  const byName = new Map(creators.map((c) => [c.handle, c]));
  const grouped = new Set<string>();
  const result: Deal[] = [];
  function score(c: Creator): PickRow {
    const hits = c.tags.filter((t) => tags.includes(t));
    const prior = Object.hasOwn(policy.signals, c.handle)
      ? policy.signals[c.handle]
      : "";
    const past = history?.evidence(c.handle);
    const hw =
      !history && category === "Hardware" && policy.hardware.includes(c.handle);
    const votes = decisions.filter(
      (v) =>
        v.handle === c.handle &&
        v.category === category &&
        v.verdict !== "neutral",
    );
    const net = votes.reduce((s, v) => s + (v.verdict === "keep" ? 1 : -1), 0);
    const evidence = [
      past?.summary,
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
        (past?.points ?? 0) +
        (history
          ? Math.min(10, hits.length * 5)
          : Math.min(24, hits.length * 12)) +
        (prior ? 18 : 0) +
        (hw ? 10 : 0) +
        Math.max(-28, Math.min(28, net * (history ? 9 : 5))) +
        (c.thin
          ? 0
          : Math.min(
              history ? 6 : 12,
              Math.log2(1 + Math.max(0, c.engagement)),
            )),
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
    const issue = bookingIssue(policy, b.handles, b.rate);
    if (issue) throw Error(issue);
    result.push({ members, rate: b.rate, shared: true });
  }
  for (const c of creators)
    if (
      !grouped.has(c.handle) &&
      c.rate &&
      c.rate > 0 &&
      !bookingIssue(policy, [c.handle], c.rate)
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
