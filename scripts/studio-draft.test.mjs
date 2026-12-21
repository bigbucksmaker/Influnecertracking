// node --experimental-strip-types scripts/studio-draft.test.mjs
import assert from "node:assert/strict";
import { budget } from "../lib/studio.ts";
import {
  DEFAULT_RESERVE,
  priceDraft,
  draftIssue,
  rosterCsv,
} from "../lib/studio-draft.ts";
const tier = { name: "Test", fee: 2000, min: 2, max: 4, aim: 3, repost: 100 };
const member = (i) => ({
  handle: `test_${i}`,
  score: 1,
  reason: '\t+test,"quote"\nline',
});
const bundle = { shared: true, rate: 300, members: [member(1), member(2)] };
const extra = { shared: false, rate: 100, members: [member(3)] };
const edited = {
  client: " =1+1",
  category: "Other",
  domain: "example.invalid",
  deals: [bundle, extra],
};
const issue = (s) => draftIssue(s, budget(s.tier, s.margin, s.other));
assert.equal(DEFAULT_RESERVE, 500);
const original = priceDraft(edited, tier, 50, DEFAULT_RESERVE);
assert.equal(issue(original), ""); // exact fit
for (const s of [
  priceDraft(edited, tier, 51, 500),
  priceDraft(edited, { ...tier, fee: 1999 }, 50, 500),
  priceDraft(edited, tier, 50, 501),
]) {
  assert.equal(s.deals, edited.deals);
  assert.match(issue(s), /^Over budget by \$/);
  assert.throws(() => rosterCsv(s, budget(s.tier, s.margin, s.other)));
}
const adjusted = priceDraft(edited, { ...tier, fee: 1000 }, 50, 0);
assert.equal(issue(adjusted), "");
assert.equal(adjusted.deals, edited.deals);
assert.equal(adjusted.tier.fee, 1000);
assert.equal(adjusted.other, 0);
assert.equal(original.tier.fee, 2000);
assert.equal(original.other, 500);
for (const other of [-1, 0.5, NaN, Infinity])
  assert.ok(issue({ ...adjusted, other }));
for (const fee of [0, NaN, 10000001, 1500.5])
  assert.ok(issue({ ...adjusted, tier: { ...tier, fee } }));
for (const deals of [
  [],
  [extra],
  [extra, extra],
  [{ ...bundle, shared: false }],
  [{ ...bundle, rate: 0 }],
])
  assert.ok(issue({ ...adjusted, deals }));
const csv = rosterCsv(adjusted, 400);
const rows = csv.slice(1).trimEnd().split("\r\n");
assert.equal(rows.length, 4);
assert.ok(rows[1].startsWith(`"' =1+1"`));
assert.ok(rows[1].includes(`"' +test,""quote"" line"`));
assert.equal(csv.split(",300,").length - 1, 1);
assert.ok(rows[1].endsWith(",1000,100,0,50,400"));
assert.ok(rows[2].includes(',1,"Shared","test_2","https://x.com/test_2","",'));
assert.ok(
  rows[3].includes(',2,"Individual","test_3","https://x.com/test_3",100,'),
);
console.log("Studio draft checks passed.");
