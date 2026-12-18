export type Reading = { t: string; views: number; engagements: number };
export type EventRow = {
  postedAt: string;
  authorUsername: string;
  isRoster: boolean;
  views: number;
  tweetId: string;
};
// All positions represent elapsed time. Never distribute an increase across a missing interval.
export function launchWindow<S extends Reading, Q extends EventRow>(
  series: S[],
  quotes: Q[],
  seconds: number,
) {
  const times = series.map((p) => Date.parse(p.t));
  const start = times[0],
    end = times.at(-1) ?? start;
  if (!Number.isFinite(start) || !(end > start)) return null;
  const span = end - start,
    limit = Math.max(120000, seconds * 2000);
  const count = Math.max(
    1,
    Math.min(60, Math.ceil(span / Math.max(60000, seconds * 1000))),
  );
  const bins = Array.from({ length: count }, (_, i) => ({
    from: start + (span * i) / count,
    to: start + (span * (i + 1)) / count,
    events: [] as Q[],
    samples: 0,
    views: 0,
    engagements: 0,
    elapsed: 0,
    gap: false,
    sparse: false,
  }));
  const index = (t: number) =>
    Math.min(count - 1, Math.max(0, Math.floor(((t - start) / span) * count)));
  for (const q of quotes) {
    const t = Date.parse(q.postedAt);
    if (t >= start && t <= end) bins[index(t)].events.push(q);
  }
  let missing = 0,
    corrections = 0,
    sparse = 0;
  const gaps: { from: number; to: number }[] = [];
  for (let i = 0; i < times.length; i++) {
    const bin = bins[index(times[i])];
    bin.samples++;
    if (!i) continue;
    const dt = times[i] - times[i - 1];
    if (dt <= 0) continue;
    const dv = series[i].views - series[i - 1].views;
    if (dt > Math.max(limit, 720000) || dv < 0) {
      if (dv < 0) corrections++;
      missing += dt;
      gaps.push({ from: times[i - 1], to: times[i] });
      for (let j = index(times[i - 1]); j <= index(times[i]); j++)
        if (bins[j].from < times[i] && bins[j].to > times[i - 1])
          bins[j].gap = true;
      continue;
    }
    if (dt > limit) {
      bin.sparse = true;
      sparse += dt;
    }
    bin.elapsed += dt;
    bin.views += dv;
    bin.engagements += series[i].engagements - series[i - 1].engagements;
  }
  return {
    start,
    end,
    span,
    gaps,
    corrections,
    coverage: Math.max(0, 1 - (missing + sparse) / span),
    sparse,
    bins: bins.map((b) => ({
      ...b,
      pace: b.elapsed ? (b.views * 60000) / b.elapsed : null,
      engPace: b.elapsed ? (b.engagements * 60000) / b.elapsed : null,
    })),
  };
}
export function cumulativeReadings(series: Reading[], seconds: number) {
  const graph: {
    time: number;
    views: number | null;
    engagements: number | null;
  }[] = [];
  for (const p of series) {
    const time = Date.parse(p.t),
      prev = graph.at(-1);
    if (
      prev &&
      (time - prev.time > Math.max(720000, seconds * 2000) ||
        p.views < (prev.views ?? 0))
    )
      graph.push({
        time: (prev.time + time) / 2,
        views: null,
        engagements: null,
      });
    graph.push({ time, views: p.views, engagements: p.engagements });
  }
  return graph;
}
