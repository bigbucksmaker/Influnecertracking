import { goal, type CommandData, type Choice } from "./command";
import { initialize, delivered, type Board } from "./execution";
export type Review = {
  data: CommandData;
  ledger: null | {
    revision: number;
    issues: string[];
    signed: number | null;
    deals: { handles: string; rate: number; paid: number; status: string }[];
  };
};
export function queryFor(c: Choice) {
  return (
    (c.key.startsWith("t:") ? "tracker=" : "campaign=") +
    encodeURIComponent(c.key.slice(2))
  );
}
export function summary(d: CommandData) {
  const o = d.observations,
    last = o.points.at(-1),
    t = d.ops?.terms;
  const multi =
    !!d.selected?.campaign &&
    d.choices.filter((c) => c.campaign === d.selected?.campaign && c.post)
      .length > 1;
  const target = multi ? null : goal(t?.target),
    views = last?.views;
  const inside = o.events.filter((x) => x.inWindow);
  return {
    last,
    multi,
    target,
    inside,
    progress: target && views != null ? (100 * views) / target : null,
    planned: t ? t.fee - t.originalSpend - t.repost - t.reserve : null,
    finished:
      !!last &&
      !!d.post &&
      !!d.windows.length &&
      !o.live &&
      d.windows.every((w) => w.end > w.start),
  };
}
export type Observation = {
  tweetId: string;
  authorUsername: string;
  postedAt: Date;
  capturedAt: Date;
  views: number;
  engagements: number;
  tracker: {
    campaignId: string | null;
    startedAt: Date;
    stoppedAt: Date | null;
    status: string;
  };
};
export function quoteIndex(rows: Observation[], now: number) {
  const map = new Map<string, Observation>();
  for (const q of rows) {
    const w = q.tracker,
      end = Math.min(
        now,
        w.stoppedAt?.getTime() ?? (w.status === "live" ? now : 0),
      );
    if (
      !w.campaignId ||
      +q.capturedAt > end ||
      +q.capturedAt < +w.startedAt ||
      q.capturedAt < q.postedAt
    )
      continue;
    const key = [w.campaignId, q.authorUsername.toLowerCase(), q.tweetId].join(
      ":",
    );
    const prior = map.get(key);
    if (!prior || prior.capturedAt < q.capturedAt) map.set(key, q);
  }
  return map;
}
export type RecordRow = {
  campaignId: string;
  campaign: { name: string; startDate: Date };
  snapshot: string;
  board: string;
  events: { payload: string }[];
};
export function appearances(
  r: RecordRow,
  quotes: ReturnType<typeof quoteIndex>,
) {
  const { board: original, terms } = initialize(JSON.parse(r.snapshot)),
    board: Board = JSON.parse(r.board);
  const people = new Map(
    original.deals.flatMap((d) =>
      d.members.map(
        (m) =>
          [
            m.handle,
            { rate: d.rate, shared: d.members.length > 1, original: true },
          ] as const,
      ),
    ) as [string, { rate: number; shared: boolean; original: boolean }][],
  );
  for (const event of r.events) {
    const action = JSON.parse(event.payload);
    if (action.kind === "replace")
      people.set(action.replacement, {
        rate: action.rate,
        shared: false,
        original: false,
      });
  }
  const current = new Map(
    board.deals.flatMap((d) =>
      d.members.map((m) => [m.handle, { m, d }] as const),
    ),
  );
  for (const [h, { d }] of current)
    if (!people.has(h))
      people.set(h, {
        rate: d.rate,
        shared: d.members.length > 1,
        original: false,
      });
  return Array.from(people, ([handle, p]) => {
    const row = current.get(handle),
      m = row?.m,
      d = row?.d,
      id = m?.quote.split("/").pop()?.split("?")[0];
    const q = id
      ? quotes.get([r.campaignId, handle.toLowerCase(), id].join(":"))
      : null;
    return {
      handle,
      campaign: r.campaignId,
      title: r.campaign.name,
      at: +r.campaign.startDate,
      category: terms.category,
      source: p.original ? "Plan" : "Replacement",
      status: m?.status ?? "Declined · replaced",
      complete: !!m && delivered(m),
      quote: !!m?.quote,
      comment: !!m?.comment,
      note: m?.note || "",
      rate: d?.rate ?? p.rate,
      shared: d ? d.members.length > 1 : p.shared,
      checked: !!d?.termsChecked,
      observed: q
        ? { views: q.views, engagements: q.engagements, at: +q.capturedAt }
        : null,
    };
  });
}
export type Appearance = ReturnType<typeof appearances>[number];
export function histories(rows: Appearance[]) {
  const people = new Map<string, Appearance[]>();
  for (const row of rows) {
    const list = people.get(row.handle) ?? [];
    list.push(row);
    people.set(row.handle, list);
  }
  return Array.from(people, ([handle, list]) => ({
    handle,
    list: list.sort((a, b) => b.at - a.at),
    confirmed: list.filter((x) => x.status === "Confirmed").length,
    delivered: list.filter((x) => x.complete).length,
    declined: list.filter((x) => x.status.startsWith("Declined")).length,
  })).sort(
    (a, b) =>
      b.confirmed - a.confirmed ||
      b.list.length - a.list.length ||
      a.handle.localeCompare(b.handle),
  );
}
