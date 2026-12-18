import assert from "node:assert/strict";
import { pairModel, recommendations, change } from "../lib/companions.ts";
const h = Array.from({ length: 16 }, (_, i) => ({
  title: `Test ${i}`,
  client: `Test ${i}`,
  members: {
    common: "posted",
    ...(i < 5
      ? {
          a: "posted",
          b: "paid",
          group: "postedBundle",
          unchecked: "unchecked",
        }
      : { c: "posted" }),
  },
}));
const m = pairModel(h);
assert.equal(m.pair("a", "b").expected, 25 / 16);
assert.equal(m.pair("a", "b").qualifies, true);
assert.equal(m.pair("common", "a").qualifies, false);
assert.equal(m.pair("a", "group"), null);
assert.equal(m.pair("a", "unchecked"), null);
assert.equal(
  pairModel(h.map((x) => ({ ...x, client: "one" }))).pair("a", "b").qualifies,
  false,
);
const d = (handle, rate) => ({
  members: [{ handle, score: 3, reason: "" }],
  rate,
  shared: false,
});
const a = d("a", 50),
  b = d("b", 80),
  c = d("c", 90),
  group = { members: [...a.members, ...c.members], rate: 95, shared: true };
assert.equal(recommendations(m, [a, b, c], [a])[0].deal, b);
assert.equal(recommendations(m, [a, b, c], [a, b]).length, 0);
assert.equal(change([a], b, "", 129, 2), null);
assert.equal(change([a], b, "", 130, 1), null);
assert.deepEqual(change([a, c], b, "c", 130, 2), [a, b]);
assert.equal(change([group], b, "c", 200, 3), null);
assert.equal(change([a], a, "", 200, 2), null);
assert.equal(change([a], b, "missing", 200, 2), null);
console.log("Pair evidence, exclusions, and swap checks passed");
