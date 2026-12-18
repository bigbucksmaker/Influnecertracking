import assert from "node:assert/strict";
import { rank, bookingIssue } from "../lib/studio.ts";
const people = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
].map((handle) => ({ handle, rate: 100, thin: true, engagement: 0, tags: [] }));
const policy = {
  shared: [],
  signals: {},
  hardware: [],
  booking: {
    one: 100,
    two: 90,
    three: "review",
    four: "confirm",
    five: "unavailable",
    six: "bundle",
  },
  agreements: [{ handles: ["six", "seven"], rate: 120, vendor: "group" }],
};
const run = (p = policy, b = []) =>
  rank(people, p, "Software", [], [], b).map((d) =>
    d.members.map((m) => m.handle).join(","),
  );
assert.deepEqual(run(), ["one", "eight"]);
assert.deepEqual(run({ ...policy, requireApproval: true }), ["one"]);
assert.deepEqual(
  run({
    ...policy,
    booking: undefined,
    agreements: undefined,
    shared: ["two"],
  }),
  people.map((c) => c.handle).filter((h) => h !== "two"),
);
assert.deepEqual(run(policy, policy.agreements), ["six,seven", "one", "eight"]);
for (const h of ["two", "three", "four", "five", "six", "seven"])
  assert.ok(bookingIssue(policy, [h], 100));
for (const h of ["one", "three", "four", "five", "six", "seven"])
  assert.throws(() => run(policy, [{ handles: [h, "eight"], rate: 120 }]));
assert.throws(() => run(policy, [{ handles: ["seven", "six"], rate: 125 }]));
assert.equal(bookingIssue(policy, ["seven", "six"], 120), "");
assert.throws(() =>
  run({ ...policy, booking: { six: "review" } }, policy.agreements),
);
console.log(
  "Booking: legacy, approval, price changes, holds, bundles and fee checks passed",
);
