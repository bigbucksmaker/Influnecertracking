import assert from "node:assert/strict";
import { launchWindow } from "../lib/launch-window.ts";
import {
  eligibleHistory,
  nextPage,
  transientSearchError,
} from "../lib/history-pages.ts";
const t = (m) => new Date(m * 60000).toISOString(),
  series = [0, 1, 2, 242, 243].map((m) => ({
    t: t(m),
    views: m * 11,
    engagements: m,
  }));
const q = [-1, 1, 90, 90, 243, 300].map((m, i) => ({
  postedAt: t(m),
  authorUsername: "test",
  tweetId: String(i),
  isRoster: false,
  views: 2,
}));
const a = launchWindow(series, q, 60);
assert.equal(a.bins.flatMap((x) => x.events).length, 4);
assert.equal(a.gaps.length, 1);
assert.equal(
  a.bins.reduce((s, b) => s + b.views, 0),
  33,
);
assert.ok(Math.abs(a.coverage - 3 / 243) < 1e-9);
assert.equal(a.bins.at(-1).pace, 11);
assert.equal(launchWindow([], q, 60), null);
assert.equal(launchWindow([series[1], series[1]], q, 60), null);
const p = {
  tweetId: "1",
  postedAt: new Date(1000),
  authorUserId: "7",
  authorUsername: "a",
};
const seen = new Set();
assert.deepEqual(
  eligibleHistory(
    [
      p,
      p,
      { ...p, tweetId: "2", authorUserId: "8" },
      { ...p, tweetId: "3", postedAt: new Date(4000) },
      { ...p, tweetId: "4", isRetweet: true },
    ],
    "7",
    "a",
    0,
    3000,
    seen,
  ),
  [p],
);
assert.equal(eligibleHistory([p], "7", "a", 0, 3000, seen).length, 0);
const cursors = new Set();
assert.equal(nextPage(true, "more", cursors, 2), "more");
assert.throws(() => nextPage(true, "more", cursors, 1));
assert.throws(() => nextPage(true, "last", cursors, 0));
assert.throws(() => nextPage(true, null, cursors, 2));
assert.equal(nextPage(false, null, cursors, 0), null);
assert.ok(transientSearchError(Object.assign(new Error(), { status: 503 })));
assert.ok(!transientSearchError(Object.assign(new Error(), { status: 429 })));
console.log(
  "Launch timing, outage, attribution boundaries, duplicate posts, cursor and retry checks passed",
);
import { cumulativeReadings } from "../lib/launch-window.ts";
assert.equal(
  cumulativeReadings(series, 60).filter((x) => x.views === null).length,
  1,
);
const sparse = launchWindow([series[0], { ...series[1], t: t(10) }], [], 60);
assert.equal(sparse.coverage, 0);
assert.ok(sparse.bins.at(-1).sparse);
