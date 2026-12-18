import assert from "node:assert/strict";
import {
  baselineAt,
  observationWindow,
  recent,
  bounds,
  withinRange,
} from "../lib/observation.ts";
const min = 60000,
  start = Date.UTC(2025, 0, 1),
  at = (n) => new Date(start + n * min).toISOString();
const points = Array.from({ length: 2200 }, (_, i) => ({ t: at(i), views: i }));
const data = recent([...points].reverse(), 2000);
assert.equal(data.truncated, true);
assert.equal(data.points.at(-1).views, 2199);
assert.equal(data.points[0].views, 200);
assert.equal(observationWindow(points.slice(0, 4), 5), null);
assert.equal(observationWindow([points[0], points[10]], 5), null);
assert.equal(observationWindow(points, 5).ref.views, 2194);
assert.equal(withinRange(at(60), 15)(at(44)), false);
assert.equal(withinRange(at(60), 15)(at(45)), true);
assert.equal(withinRange(at(61), 15)(at(45)), false);
assert.equal(
  bounds(new Date(at(5)), new Date(at(60))).lte.toISOString(),
  at(60),
);
assert.equal(bounds(new Date(at(5)), null).gte.toISOString(), at(0));
const f = [{ capturedAt: new Date(start), followers: 20 }];
assert.equal(baselineAt(f, start - 7 * 86400000), null);
assert.equal(baselineAt(f, start - 3600000), 20);
console.log(
  "Timeline limits, stop bounds, sparse windows and follower baselines passed",
);
