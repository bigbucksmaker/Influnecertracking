import assert from "node:assert/strict";
import { sessions, uniqueByPost, evidence } from "../lib/session-evidence.ts";
import { launchWindow } from "../lib/launch-window.ts";
const time = (m) => new Date(m * 60000);
const r = (m, id, status = "stopped") => ({
  post: { id },
  status,
  startedAt: time(m).toISOString(),
});
const g = sessions([r(0, "a", "live"), r(90, "a"), r(120, "b")]);
assert.equal(g.length, 2);
assert.equal(g.find((x) => x.length === 2)[0].status, "live");
const counts = uniqueByPost(
  [
    ["1", "q"],
    ["2", "q"],
    ["2", "x"],
    ["3", "q"],
  ].map(([trackerId, tweetId]) => ({ trackerId, tweetId })),
  new Map([
    ["1", "a"],
    ["2", "a"],
    ["3", "b"],
  ]),
);
assert.equal(counts.get("a"), 2);
assert.equal(counts.get("b"), 1);
const sample = (m, viewCount) => ({ capturedAt: time(m), viewCount });
const sparse = evidence(
  [0, 10, 20, 30].map((m) => sample(m, m * 15)),
  60,
);
assert.equal(sparse.coverage, 0);
assert.equal(sparse.peak, null);
const close = evidence(
  [sample(0, 10), sample(1, 20), sample(2, 10), sample(12, 900)],
  60,
);
assert.equal(close.peak, 10);
assert.equal(close.closeIntervals, 1);
const series = [0, 30].map((m) => ({
  t: time(m).toISOString(),
  views: m,
  engagements: 0,
}));
const quotes = Array.from({ length: 701 }, (_, i) => ({
  tweetId: String(i),
  authorUsername: "test",
  postedAt: time(i === 700 ? -1 : i % 31).toISOString(),
  views: 1,
  isRoster: i % 2 === 0,
}));
const bins = launchWindow(series, quotes, 60).bins;
assert.equal(bins.flatMap((x) => x.events).length, 700);
assert.equal(
  bins.flatMap((x) => x.events).filter((q) => q.isRoster).length,
  350,
);
console.log(
  "Session identity, quote deduplication, sparse rates, corrections, time boundaries and 700-quote timeline passed",
);
