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
import { historyModel } from "../lib/studio.ts";
const hist = [
  {
    client: "Brand",
    title: "Launch",
    category: "Software",
    date: "2025-02-03",
    members: {
      one: "posted",
      two: "postedBundle",
      three: "paid",
      four: "unchecked",
    },
  },
  {
    client: "Example",
    title: "Another",
    category: "Software",
    date: "2025-02-02",
    members: { one: "posted", five: "listed" },
  },
];
const ctx = { client: "New", aim: 3 };
const m = historyModel(hist, "Software", ctx);
assert.equal(m.evidence("one").clients, 2);
assert.equal(m.evidence("unknown").points, 0);
assert.ok(m.evidence("one").points > m.evidence("two").points);
assert.ok(m.evidence("three").points > m.evidence("four").points);
assert.equal(m.evidence("three").posted, 0);
assert.deepEqual(
  rank(creators, { ...policy, history: [] }, "Hardware", [], [], b, ctx),
  deals,
);
const next = rank(
  creators,
  { ...policy, history: hist },
  "Software",
  [],
  [],
  b,
  ctx,
);
assert.equal(next[0].rate, 600);
assert.ok(next[0].members[0].reason.includes("2 marked posted"));
assert.equal(
  historyModel(hist, "Other", { ...ctx, reference: "Launch" }).sources[0].r
    .title,
  "Launch",
);
console.log("History checks passed");
