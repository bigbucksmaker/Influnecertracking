import test from "node:test";
import assert from "node:assert/strict";
import {
  summary,
  appearances,
  quoteIndex,
  histories,
  type Observation,
} from "../lib/launch-review";
import { observe, members, type CommandData } from "../lib/command";
import { initialize, totals } from "../lib/execution";
const plan = {
  client: "Test",
  domain: "",
  category: "Test",
  tier: { name: "1M", min: 3, max: 3, fee: 10000, repost: 900 },
  margin: 50,
  other: 100,
  deals: [
    { shared: true, rate: 1500, members: [{ handle: "a" }, { handle: "b" }] },
    { shared: false, rate: 600, members: [{ handle: "c" }] },
  ],
};
const { terms, board } = initialize(plan);
board.deals[0].members[0].quote = "https://x.com/a/status/123";
board.deals[1].members[0].handle = "d";
board.deals[1].rate = 700;
const row = {
  campaignId: "first",
  campaign: { name: "Fixture", startDate: new Date(100) },
  snapshot: JSON.stringify(plan),
  board: JSON.stringify(board),
  events: [
    {
      payload: JSON.stringify({ kind: "replace", replacement: "d", rate: 700 }),
    },
  ],
};
const q: Observation = {
  tracker: {
    campaignId: "first",
    status: "stopped",
    startedAt: new Date(0),
    stoppedAt: new Date(100),
  },
  tweetId: "123",
  postedAt: new Date(10),
  authorUsername: "A",
  capturedAt: new Date(20),
  views: 5,
  engagements: 2,
};
test("original selection, replacement and full shared rate remain distinct", () => {
  const a = appearances(row, new Map());
  assert.equal(a.length, 4);
  assert.equal(a[0].shared, true);
  assert.equal(a[0].rate, 1500);
  assert.equal(a[2].status, "Declined · replaced");
  assert.equal(a[3].rate, 700);
  assert.equal(totals(terms, board).projected, 2200);
  assert.equal(histories(a).find((x) => x.handle === "c")?.declined, 1);
});
test("post, author, campaign and capture boundary all required; prefer latest valid reading", () => {
  const unrelated = [
    { ...q, tweetId: "321" },
    { ...q, authorUsername: "other" },
    { ...q, tracker: { ...q.tracker, campaignId: "other" } },
    { ...q, capturedAt: new Date(101) },
  ];
  assert.equal(appearances(row, quoteIndex(unrelated, 200))[0].observed, null);
  assert.equal(
    appearances(
      row,
      quoteIndex(
        [...unrelated, { ...q, capturedAt: new Date(90), views: 10 }, q],
        200,
      ),
    )[0].observed?.views,
    10,
  );
});
test("no data is not zero; multi-post targets never duplicated; immutable plan is independent of replacements", () => {
  const selected = {
    key: "t:x",
    label: "",
    post: "123",
    campaign: "first",
    active: false,
  };
  const d: CommandData = {
    selected,
    choices: [selected],
    now: 200,
    post: null,
    launch: 100,
    windows: [],
    observations: observe([], [], [], [], 200),
    ops: {
      terms,
      stats: totals(terms, board),
      members: members(board),
      zone: "UTC",
      expenses: null,
    },
    opsUnavailable: false,
  };
  assert.equal(summary(d).target, 1000000);
  assert.equal(summary(d).progress, null);
  assert.equal(summary(d).planned, 6900);
  assert.equal(d.ops?.stats.profit, 6800);
  assert.equal(summary(d).finished, false);
  d.choices.push({ ...selected, key: "t:y", post: "456" });
  assert.equal(summary(d).target, null);
});
