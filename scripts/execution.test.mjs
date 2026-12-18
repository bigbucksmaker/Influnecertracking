import test from "node:test";
import assert from "node:assert/strict";
import { change, initialize, launchInstant, totals } from "../lib/execution.ts";
const sample = {
  client: "Demo",
  domain: "product.dev",
  category: "Software",
  margin: 50,
  other: 50,
  tier: { name: "Small", min: 2, max: 4, fee: 1500, repost: 100 },
  deals: [
    {
      shared: true,
      rate: 300,
      members: [{ handle: "first" }, { handle: "second" }],
    },
    { shared: false, rate: 200, members: [{ handle: "third" }] },
  ],
};
function fixture() {
  const { terms, board } = initialize(sample);
  let b = board;
  return {
    terms,
    initial: board,
    get board() {
      return b;
    },
    get summary() {
      return totals(terms, b);
    },
    apply(c) {
      const r = change(terms, b, c);
      b = r.board;
      return r;
    },
  };
}
const terms = { kind: "terms", handle: "first", checked: true };
const confirm = {
  kind: "status",
  handles: ["first", "second"],
  status: "Confirmed",
};
const proof = {
  kind: "proof",
  handle: "first",
  quote: "https://twitter.com/FIRST/status/123?s=20",
  comment: "https://x.com/first/status/456",
  note: "Reviewed",
};
test("time zone conversion covers day changes, half hours, DST gaps and folds", () => {
  assert.equal(
    launchInstant("2027-01-01T00:00", "Asia/Dubai").toISOString(),
    "2026-12-31T20:00:00.000Z",
  );
  assert.equal(
    launchInstant("2027-01-01T05:30", "Asia/Kolkata").getTime(),
    Date.UTC(2027, 0, 1),
  );
  for (const d of ["2026-03-08T02:30", "2026-11-01T01:30", "2026-02-30T12:00"])
    assert.throws(() => launchInstant(d, "America/New_York"));
  assert.throws(() => launchInstant("2026-12-01T10:00", "Unknown/Zone"));
});
test("frozen price, pending statuses, duplicate and budget validation", () => {
  const s = structuredClone(sample),
    b = initialize(s);
  s.deals[0].rate = 999;
  assert.equal(b.board.deals[0].rate, 300);
  assert.throws(() => initialize(s));
  s.deals[0].rate = 300;
  s.deals[1].members[0].handle = "first";
  assert.throws(() => initialize(s));
  assert.equal(b.board.deals[1].members[0].status, "Pending");
});
test("atomic status changes, full agreement cost and no partial payment before all confirmations", () => {
  const x = fixture();
  assert.throws(() => x.apply(confirm));
  x.apply(terms);
  assert.throws(() => x.apply({ ...confirm, handles: ["first", "third"] }));
  assert.equal(x.summary.accepted, 0);
  x.apply({ ...confirm, handles: ["first"] });
  x.apply({ kind: "status", handles: ["second"], status: "Declined" });
  assert.equal(x.summary.projected, 500);
  assert.equal(x.summary.confirmed, 0);
  const payment = { kind: "payment", handle: "second", paid: 100 };
  assert.throws(() => x.apply(payment));
  x.apply(confirm);
  x.apply(payment);
  assert.equal(x.summary.confirmed, 300);
  assert.equal(x.summary.paid, 100);
  assert.equal(x.summary.due, 200);
  assert.throws(() => x.apply({ ...payment, paid: 301 }));
  assert.throws(() => x.apply({ ...confirm, status: "Declined" }));
  assert.equal(x.initial.deals[0].paid, 0);
});
test("two distinct manual links per creator, independent of detection", () => {
  const x = fixture();
  assert.throws(() => x.apply(proof));
  x.apply(terms);
  x.apply(confirm);
  x.apply({ ...proof, comment: "" });
  assert.equal(x.summary.done, 0);
  for (const comment of [
    "https://x.com/second/status/20",
    "https://x.com/first/status/123",
    "https://other.dev/first/status/20",
  ])
    assert.throws(() => x.apply({ ...proof, comment }));
  x.apply(proof);
  assert.equal(x.summary.done, 1);
  assert.equal(x.summary.complete, 0);
  assert.equal(
    x.board.deals[0].members[0].quote,
    "https://x.com/first/status/123",
  );
  x.apply({
    ...proof,
    handle: "second",
    quote: "https://x.com/second/status/111",
    comment: "https://x.com/second/status/222",
  });
  assert.equal(x.summary.complete, 300);
  assert.throws(() => x.apply({ ...confirm, status: "Contacted" }));
});
test("replacement restrictions and expenses replace reserve, not double counted", () => {
  const x = fixture();
  const swap = {
    kind: "replace",
    handle: "third",
    replacement: "newname",
    rate: 250,
  };
  assert.throws(() => x.apply(swap));
  x.apply({ kind: "status", handles: ["first", "third"], status: "Declined" });
  assert.throws(() => x.apply({ ...swap, handle: "first" }));
  assert.throws(() => x.apply({ ...swap, rate: 301 }));
  assert.throws(() => x.apply({ ...swap, replacement: "second" }));
  assert.equal(x.summary.profit, 1050);
  x.apply(swap);
  assert.equal(x.summary.profit, 800);
  assert.equal(x.board.deals[1].termsChecked, false);
  x.apply({ kind: "expense", expenses: 0 });
  assert.equal(x.summary.profit, 850);
  x.apply({ kind: "expense", expenses: 60 });
  assert.equal(x.summary.profit, 790);
});
