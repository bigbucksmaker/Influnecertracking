import assert from "node:assert/strict";
import { budget, rank, allocate } from "../lib/studio.ts";
const tier = { fee: 100000, repost: 10000, aim: 3 };
assert.equal(budget(tier, 37, 5000), 48000);
const creators = ["one", "two", "three", "four"].map((handle) => ({
  handle,
  tags: [],
  rate: 500,
  engagement: 10,
  thin: false,
}));
const policy = { signals: {}, shared: ["two"], hardware: [] };
const b = [{ handles: ["one", "two"], rate: 600 }];
const run = (v = [], bundles = b) =>
  rank(creators, policy, "Hardware", [], v, bundles);
const deals = run();
assert.equal(deals.length, 3);
assert.equal(run([], []).length, 3);
assert.throws(() => run([], b.concat(b)));
const chosen = allocate(deals, tier, 1100);
assert.equal(chosen.flatMap((x) => x.members).length, 3);
assert.equal(
  chosen.reduce((s, d) => s + d.rate, 0),
  1100,
);
assert.equal(allocate(deals, tier, 300).length, 0);
const v = {
  handle: "three",
  category: "Hardware",
  verdict: "replace",
  reason: "Value",
};
assert.ok(run([v])[1].members[0].score < deals[1].members[0].score);
assert.equal(
  run([{ ...v, category: "Other" }])[1].members[0].score,
  deals[1].members[0].score,
);
const big = rank(
  Array.from({ length: 420 }, (_, i) => ({
    ...creators[0],
    handle: `u${i}`,
    rate: i + 10,
    engagement: i,
  })),
  policy,
  "Other",
  [],
  [],
  [],
);
assert.equal(allocate(big, { ...tier, aim: 150 }, 100000).length, 150);
console.log("Studio engine checks passed");
