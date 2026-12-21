import assert from "node:assert/strict";
import { allocate } from "../lib/studio.ts";
import { scenario, retains, keys, total } from "../lib/roster-scenarios.ts";
const deal = (names, rate, score) => ({
  members: names
    .split("")
    .map((handle) => ({ handle, score, reason: "review" })),
  shared: names.length > 1,
  rate,
});
const bundle = deal("ab", 50, 1),
  c = deal("c", 40, 14),
  d = deal("d", 35, 1),
  pool = [bundle, c, d],
  locked = new Set(["a", "b"]);
const plan = (m, room = 90, ds = pool) =>
  scenario(
    ds,
    [bundle],
    locked,
    { aim: 3, max: 3 },
    room,
    m,
    new Map([["d", 1]]),
    allocate,
  ).deals;
assert.deepEqual(keys(plan("Proven")), ["a", "b", "c"]);
assert.deepEqual(keys(plan("Audience fit")), ["a", "b", "d"]);
assert.equal(total(plan("Balanced", 85)), 85);
assert.throws(() => plan("Proven", 49));
assert.throws(() => plan("Proven", 99, [{ ...bundle, rate: 52 }, c, d]));
assert.equal(retains([bundle], [c], locked), false);
assert.equal(pool[2].members[0].score, 1);
console.log(
  "Strategy weights, exact budget, bundle locks, changed prices and immutability passed",
);
