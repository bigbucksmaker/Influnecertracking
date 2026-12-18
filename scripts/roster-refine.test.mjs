import assert from "node:assert/strict";
import { refine, record, travel, teamEvidence } from "../lib/roster-refine.ts";
const deal = (names, rate, score = 1) => ({
  members: [...names].map((handle) => ({ handle, score })),
  rate,
  shared: names.length > 1,
});
const current = [deal("ab", 75), deal("c", 50), deal("d", 40)];
const pool = [...current, deal("e", 15), deal("f", 30, 4), deal("gh", 40)];
const tier = { min: 4, max: 6 },
  locks = new Set(["a", "b"]);
assert.equal(refine(current, pool, locks, tier, 165), current);
const plan = refine(current, pool, locks, tier, 145);
assert.deepEqual(plan, [current[0], current[2], pool[4]]);
assert.throws(() => refine(current, pool, locks, tier, 100));
assert.throws(() => refine(current, [...pool, deal("c", 1)], locks, tier, 160));
let seed = 25235;
const pick = (n) => (seed = (seed * 16807) % 2147483647) % n;
const flatten = (rows) => rows.flatMap((x) => x.members.map((m) => m.handle));
const price = (rows) => rows.reduce((n, x) => x.rate + n, 0);
for (let i = 0; i < 300; i++) {
  const all = ["ab", "c", "d", "e", "fg", "h", "i", "j"].map((x) =>
    deal(x, pick(90) + 1, pick(50)),
  );
  const before = all.slice(0, 3 + pick(3)),
    pins = new Set(flatten(before.filter(() => !pick(4)))),
    room = pick(320),
    goal = flatten(before).length;
  let optimum = -1;
  for (let mask = 0; mask < 256; mask++) {
    const ds = all.filter((_, j) => mask & (1 << j)),
      h = flatten(ds);
    if (
      h.length !== goal ||
      price(ds) > room ||
      [...pins].some((p) => !h.includes(p))
    )
      continue;
    optimum = Math.max(
      optimum,
      h.filter((x) => flatten(before).includes(x)).length,
    );
  }
  if (optimum < 0) {
    assert.throws(() =>
      refine(before, all, pins, { min: goal, max: goal }, room),
    );
    continue;
  }
  const actual = refine(before, all, pins, { min: goal, max: goal }, room);
  assert.equal(flatten(actual).length, goal);
  assert.equal(
    flatten(actual).filter((h) => flatten(before).includes(h)).length,
    optimum,
  );
  assert.ok(price(actual) <= room);
  assert.ok([...pins].every((h) => flatten(actual).includes(h)));
}
let history = { back: [], forward: [] };
for (let i = 0; i < 35; i++) history = record(history, { id: i });
assert.equal(history.back.length, 30);
const undo = travel(history, { id: 35 }, true);
assert.equal(undo.value.id, 34);
assert.equal(travel(undo.trail, undo.value, false).value.id, 35);
assert.equal(record(undo.trail, undo.value).forward.length, 0);
const flags = teamEvidence(
  { a: "Team: influence and traction", b: "Value" },
  ["keep", "replace", "neutral"].map((verdict) => ({
    verdict,
    handle: "c",
    category: "Software",
    reason: "Influential followers",
  })),
  "Software",
);
assert.equal(flags.get("a").prior, true);
assert.equal(flags.has("b"), false);
assert.deepEqual(flags.get("c"), { prior: false, keeps: 1, replaces: 1 });
console.log(
  "300 exhaustive small-roster comparisons, bundle locks, branching undo and influence flags passed",
);
