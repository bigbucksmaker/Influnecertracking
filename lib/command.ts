import type { Board, Terms, totals } from "./execution";
export type Window = {
  id: string;
  start: number;
  end: number;
  live: boolean;
  interval: number;
  checked: number | null;
};
export type Counter = {
  at: number;
  views: number;
  engagements: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number;
};
export type Quote = {
  at: number;
  captured: number;
  id: string;
  handle: string;
  views: number;
  engagements: number;
  tracker: string;
};
export type Choice = {
  key: string;
  label: string;
  active: boolean;
  post: string | null;
  campaign: string | null;
};
export type Operations = {
  zone: string;
  terms: Terms;
  expenses: number | null;
  stats: ReturnType<typeof totals>;
  members: ReturnType<typeof members>;
};
export function members(board: Board) {
  return board.deals.flatMap((d) =>
    d.members.map((m) => ({
      handle: m.handle.toLowerCase(),
      status: m.status,
      quote: !!m.quote,
      comment: !!m.comment,
      quoteId: m.quote.split("/").pop()?.split("?")[0] || "",
      shared: d.members.length > 1,
    })),
  );
}
export function goal(label?: string) {
  const match = /^(\d+(?:\.\d+)?)\s*([km]?)$/i.exec(label?.trim() ?? "");
  if (!match) return null;
  const target =
    Number(match[1]) *
    (match[2].toLowerCase() === "m" ? 1e6 : match[2] ? 1e3 : 1);
  return Number.isSafeInteger(target) && target > 0 ? target : null;
}
export function groupChoices(
  rows: {
    id: string;
    campaign: string | null;
    post: string;
    label: string;
    active: boolean;
  }[],
  campaigns: { id: string; name: string }[],
) {
  const choices: Choice[] = [];
  const seen = new Set<string>(),
    linked = new Set<string>();
  for (const row of rows) {
    const key = JSON.stringify([row.campaign, row.post]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (row.campaign) linked.add(row.campaign);
    choices.push({
      key: "t:" + row.id,
      post: row.post,
      campaign: row.campaign,
      label: row.label,
      active: row.active,
    });
  }
  for (const c of campaigns)
    if (!linked.has(c.id))
      choices.push({
        key: "c:" + c.id,
        post: null,
        campaign: c.id,
        label: c.name,
        active: false,
      });
  return choices;
}
export function observe(
  windows: Window[],
  readings: Counter[],
  quotes: Quote[],
  roster: ReturnType<typeof members>,
  now: number,
) {
  const within = (w: Window, t: number) => t >= w.start && t <= w.end;
  const people = new Map(roster.map((m) => [m.handle, m]));
  const byId = new Map(windows.map((w) => [w.id, w]));
  const unique = new Map<string, Quote>();
  for (const q of quotes) {
    const w = byId.get(q.tracker);
    if (
      !w ||
      q.at > w.end ||
      q.captured > w.end ||
      q.captured < q.at ||
      !/^[0-9]+$/.test(q.id)
    )
      continue;
    const prev = unique.get(q.id);
    if (!prev || q.captured > prev.captured) unique.set(q.id, q);
  }
  const events = [...unique.values()]
    .map((q) => {
      const handle = q.handle.toLowerCase(),
        person = people.get(handle);
      return {
        ...q,
        handle,
        matched: !!person,
        verified: person?.quoteId === q.id,
        inWindow: windows.some((w) => within(w, q.at)),
      };
    })
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  const points: (Counter & { breakBefore: boolean })[] = [];
  let peak = 0,
    skipped = 0,
    gaps = 0;
  for (const r of [...readings].sort((a, b) => a.at - b.at)) {
    const prev = points.at(-1);
    const active = windows.filter((w) => within(w, r.at));
    if (!active.length || prev?.at === r.at) continue;
    if (peak > 100 && r.views < peak * 0.5) {
      skipped++;
      continue;
    }
    peak = Math.max(peak, r.views);
    const breakBefore =
      !!prev &&
      (r.views < prev.views ||
        r.engagements < prev.engagements ||
        !active.some(
          (w) =>
            within(w, prev.at) &&
            r.at - prev.at <= Math.max(720000, 2000 * w.interval),
        ));
    if (breakBefore) gaps++;
    points.push({ ...r, breakBefore });
  }
  const latest = points.at(-1),
    before = points.at(-2),
    live = windows.filter((w) => w.live),
    interval = live.length ? Math.min(...live.map((w) => w.interval)) : 0;
  const stale =
    !!live.length &&
    (!latest ||
      !live.some((w) => within(w, latest.at)) ||
      now - latest.at > Math.max(720000, interval * 2000));
  const elapsed = latest && before ? latest.at - before.at : 0;
  const pace =
    latest && before && !stale && !latest.breakBefore && elapsed > 0
      ? {
          rate: ((latest.views - before.views) * 60000) / elapsed,
          elapsed,
          delta: latest.views - before.views,
        }
      : null;
  return { points, events, skipped, gaps, stale, pace, live: !!live.length };
}
export type CommandData = {
  now: number;
  choices: Choice[];
  selected: Choice | null;
  windows: Window[];
  post: {
    text: string;
    author: string;
    published: number;
    name: string | null;
  } | null;
  launch: number | null;
  ops: Operations | null;
  opsUnavailable: boolean;
  observations: ReturnType<typeof observe>;
};
