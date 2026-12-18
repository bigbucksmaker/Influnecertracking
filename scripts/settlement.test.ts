import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Board, Member, Terms } from "../lib/execution";
import { blockers } from "../lib/settlement";

const terms: Terms = {
  client: "Test",
  domain: "",
  category: "",
  target: "",
  fee: 500,
  repost: 100,
  reserve: 50,
  originalSpend: 250,
  margin: 10,
};
function member(handle: string, id: number): Member {
  const url = `https://x.com/${handle}/status/`;
  return {
    handle,
    status: "Confirmed",
    quote: url + id,
    comment: url + (id + 1),
    note: "",
  };
}
function ready(): Board {
  return {
    expenses: 0,
    deals: [
      {
        members: [member("a", 1), member("b", 3)],
        termsChecked: true,
        rate: 200,
        paid: 200,
      },
      { members: [member("c", 5)], termsChecked: true, rate: 50, paid: 50 },
    ],
  };
}
function reject(edit: (board: Board) => void) {
  const board = ready();
  edit(board);
  assert.ok(blockers(terms, board).length, String(edit));
}

test("explicit zero counts, reserve fallback does not; a real loss may be reconciled", () => {
  assert.deepEqual(blockers(terms, ready()), []);
  assert.deepEqual(blockers(terms, { ...ready(), expenses: 600 }), []);
  reject((b) => (b.expenses = null));
});
test("declines are unpaid with no proof; mixed agreements remain open", () => {
  const b = ready(),
    d = b.deals[0];
  d.paid = 0;
  d.termsChecked = false;
  for (const m of d.members)
    Object.assign(m, { status: "Declined", quote: "", comment: "" });
  assert.deepEqual(blockers(terms, b), []);
  d.paid = 1;
  assert.ok(blockers(terms, b).length);
  d.paid = 0;
  d.members[0].quote = member("a", 1).quote;
  assert.ok(blockers(terms, b).length);
  for (const status of ["Pending", "Contacted", "Declined"] as const)
    reject((b) =>
      Object.assign(b.deals[0].members[0], { status, quote: "", comment: "" }),
    );
});
test("both author-matched proofs, distinct across deals and URL variants", () => {
  for (const field of ["comment", "quote"] as const)
    for (const invalid of [
      "",
      "garbage",
      "https://x.com/a/status/9",
      "https://twitter.com/c/status/1?s=20",
    ])
      reject((b) => (b.deals[1].members[0][field] = invalid));
  reject((b) => (b.deals[0].members[0].comment = b.deals[0].members[0].quote));
});
test("nonempty agreements, unique members, checked terms and exact payment", () => {
  reject((b) => (b.deals = []));
  reject((b) => (b.deals[0].members = []));
  reject((b) => (b.deals[1].members = [member("a", 10)]));
  reject((b) => (b.deals[0].termsChecked = false));
  for (const paid of [0, 199, 201]) reject((b) => (b.deals[0].paid = paid));
});
test("reject invalid USD even when rate equals payment", () => {
  assert.ok(blockers({ ...terms, fee: 0 }, ready()).length);
  reject((b) => (b.deals[0].rate = b.deals[0].paid = 0));
  for (const invalid of [-1, 0.1, NaN, Infinity, 10_000_001]) {
    for (const field of ["fee", "repost", "reserve", "originalSpend"])
      assert.ok(blockers({ ...terms, [field]: invalid }, ready()).length);
    reject((b) => (b.expenses = invalid));
    reject((b) => (b.deals[0].rate = b.deals[0].paid = invalid));
  }
});
