import type { Deal, Decision, Policy, Tier } from "./studio";
const handles = (d: Deal) => d.members.map((m) => m.handle);
const seats = (ds: Deal[]) => ds.reduce((s, d) => s + d.members.length, 0);
const spend = (ds: Deal[]) => ds.reduce((s, d) => s + d.rate, 0);
const score = (d: Deal) => d.members.reduce((s, m) => s + m.score, 0);
const key = (d: Deal) => handles(d).sort().join(",");
// Each account belongs to exactly one available deal. Under this invariant,
// the lowest cost for each retained/new seat count proves feasibility.
function minimum(ds: Deal[], limit: number) {
  type Path = { cost: number; points: number; item?: Deal; prev?: Path };
  const states: (Path | undefined)[] = Array(limit + 1);
  states[0] = { cost: 0, points: 0 };
  for (const d of ds) {
    const n = d.members.length,
      delta = score(d);
    for (let i = limit; i >= n; i--) {
      const prev = states[i - n];
      if (!prev) continue;
      const cost = prev.cost + d.rate,
        points = prev.points + delta,
        x = states[i];
      if (!x || cost < x.cost || (cost === x.cost && points > x.points))
        states[i] = { cost, points, item: d, prev };
    }
  }
  return (n: number) => {
    let x = states[n];
    if (!x) return;
    const result: Deal[] = [];
    while (x?.item) {
      result.push(x.item);
      x = x.prev;
    }
    return result.reverse();
  };
}
export function refine(
  current: Deal[],
  pool: Deal[],
  locked: Set<string>,
  tier: Tier,
  room: number,
) {
  if (
    !Number.isSafeInteger(room) ||
    room < 0 ||
    !Number.isInteger(tier.max) ||
    tier.max > 200 ||
    tier.min < 1 ||
    tier.min > tier.max
  )
    throw Error("Check the package and budget.");
  const offered = new Map(pool.map((d) => [key(d), d]));
  const selected = new Set(current.map(key));
  for (const list of [pool, current])
    if (
      list.some(
        (d) =>
          !d.members.length || !Number.isSafeInteger(d.rate) || d.rate <= 0,
      ) ||
      new Set(list.flatMap(handles)).size !== seats(list)
    )
      throw Error("Review duplicate handles or invalid agreements.");
  if (
    current.some((d) => offered.get(key(d))?.rate !== d.rate) ||
    [...locked].some((h) => !current.some((d) => handles(d).includes(h)))
  )
    throw Error(
      "A price or agreement changed. Review the current roster before refining.",
    );
  const target = Math.min(tier.max, Math.max(tier.min, seats(current)));
  if (target === seats(current) && spend(current) <= room) return current;
  const pinned = (d: Deal) => handles(d).some((h) => locked.has(h)),
    fixed = current.filter(pinned),
    remaining = target - seats(fixed),
    budget = room - spend(fixed);
  if (remaining < 0 || budget < 0)
    throw Error(
      "Locked agreements exceed the available budget or count. Review locks first.",
    );
  const existing = current.filter((d) => !pinned(d)),
    fresh = pool.filter((d) => !selected.has(key(d)));
  const old = minimum(existing, remaining),
    replacement = minimum(fresh, remaining);
  for (let keep = remaining; keep >= 0; keep--) {
    const a = old(keep),
      b = replacement(remaining - keep);
    if (!a || !b) continue;
    let slack = budget - spend(a) - spend(b);
    if (slack < 0) continue;
    // Preserve seat counts and membership class. Use headroom to improve fit,
    // not to spend for its own sake. Fit is a tie-breaker, not a promised optimum.
    for (const [chosen, options] of [
      [a, existing],
      [b, fresh],
    ] as const) {
      const used = new Set(chosen);
      chosen.sort((l, r) => score(l) - score(r));
      for (let i = 0; i < chosen.length; i++) {
        const before = chosen[i];
        let best = before;
        for (const d of options) {
          if (
            used.has(d) ||
            d.members.length !== before.members.length ||
            d.rate > slack + before.rate
          )
            continue;
          if (
            score(d) > score(best) ||
            (score(d) === score(best) && d.rate < best.rate)
          )
            best = d;
        }
        slack += before.rate - best.rate;
        used.delete(before);
        used.add(best);
        chosen[i] = best;
      }
    }
    return [...current.filter((d) => pinned(d) || a.includes(d)), ...b];
  }
  throw Error(
    `No affordable ${target}-creator roster with these locks and agreements. Review budget or locks. No changes applied.`,
  );
}
export function teamEvidence(
  signals: Policy["signals"],
  votes: Decision[],
  category: string,
) {
  const flags = new Map<
    string,
    { prior: boolean; keeps: number; replaces: number }
  >();
  for (const [handle, note] of Object.entries(signals))
    if (/\binfluen(?:ce|tial)\b/i.test(note))
      flags.set(handle, { prior: true, keeps: 0, replaces: 0 });
  for (const v of votes) {
    if (
      v.category !== category ||
      v.reason !== "Influential followers" ||
      !["keep", "replace"].includes(v.verdict)
    )
      continue;
    const item = flags.get(v.handle) ?? { prior: false, keeps: 0, replaces: 0 };
    if (v.verdict === "keep") item.keeps++;
    else item.replaces++;
    flags.set(v.handle, item);
  }
  return flags;
}
export type Trail<T> = { back: T[]; forward: T[] };
export function record<T>(s: Trail<T>, entry: T): Trail<T> {
  return { back: [...s.back.slice(-29), entry], forward: [] };
}
export function travel<T>(s: Trail<T>, entry: T, undo: boolean) {
  const from = undo ? s.back : s.forward;
  const value = from.at(-1);
  if (!value) return null;
  return {
    value,
    trail: undo
      ? { back: from.slice(0, -1), forward: [...s.forward, entry] }
      : { back: [...s.back, entry], forward: from.slice(0, -1) },
  };
}
