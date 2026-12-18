// A metric cannot cover a period for which we have no observations.
export function baselineAt(
  points: { capturedAt: Date; followers: number }[],
  target: number,
  tolerance = 24 * 3600000,
) {
  let closest: number | null = null,
    best = Infinity;
  for (const p of points) {
    const diff = Math.abs(p.capturedAt.getTime() - target);
    if (diff <= tolerance && diff < best) {
      closest = p.followers;
      best = diff;
    }
  }
  return closest;
}
export function recent<T>(newestFirst: T[], limit: number) {
  return {
    points: newestFirst.slice(0, limit).reverse(),
    truncated: newestFirst.length > limit,
  };
}
export function bounds(start: Date, end: Date | null) {
  return {
    gte: new Date(start.getTime() - 300000),
    ...(end ? { lte: end } : {}),
  };
}
export function observationWindow<T extends { t: string }>(
  series: T[],
  minutes: number,
) {
  const last = series.at(-1);
  if (!last || minutes <= 0) return null;
  const end = Date.parse(last.t),
    span = minutes * 60000,
    slack = Math.min(60000, span * 0.2);
  let previous = end;
  for (let i = series.length - 2; i >= 0; i--) {
    const t = Date.parse(series[i].t);
    if (previous - t > Math.max(120000, span * 0.5)) return null;
    if (end - t >= span)
      return end - t <= span + slack
        ? { ref: series[i], last, spanMin: (end - t) / 60000 }
        : null;
    previous = t;
  }
  return null;
}
export function withinRange(last: string | undefined, minutes: number | null) {
  const start =
    minutes == null || !last ? -Infinity : Date.parse(last) - minutes * 60000;
  return (t: string) => Date.parse(t) >= start;
}
