import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { observe, groupChoices, members, goal } from "../lib/command.ts";
import { initialize, totals } from "../lib/execution.ts";
const minute = 60000,
  window = {
    id: "t",
    start: minute,
    end: 10 * minute,
    interval: 60,
    live: false,
    checked: null,
  };
const sample = (t, views) => ({
  at: t * minute,
  views,
  engagements: t,
  likes: 0,
  reposts: 0,
  replies: 0,
  quotes: 0,
  bookmarks: 0,
});
const quote = (id, at, captured, tracker = "t") => ({
  at: at * minute,
  captured: captured * minute,
  tracker,
  id: String(id),
  handle: "FIRST",
  views: captured * 50,
  engagements: 2,
});
const snapshot = {
  client: "Sample",
  domain: "sample.dev",
  category: "Other",
  tier: { name: "3M", fee: 10000, repost: 500, min: 1, max: 4 },
  margin: 50,
  other: 200,
  deals: [
    {
      rate: 1200,
      shared: true,
      members: [{ handle: "first" }, { handle: "second" }],
    },
  ],
};
const { board, terms } = initialize(snapshot);
board.deals[0].members[0].note = "internal-only";
board.deals[0].members[0].quote = "https://x.com/first/status/1";
test("numeric targets only, no guess for custom labels", () => {
  assert.equal(goal("3M"), 3000000);
  assert.equal(goal("500K"), 500000);
  assert.equal(goal("2.5 M"), 2500000);
  for (const t of ["test", "0", "3M special", undefined])
    assert.equal(goal(t), null);
});
test("separate posts and campaigns; collapse only identical pairs", () => {
  const t = {
    post: "44",
    label: "first",
    id: "a",
    campaign: "x",
    active: true,
  };
  const c = groupChoices(
    [
      t,
      { ...t, id: "b" },
      { ...t, id: "c", campaign: "y" },
      { ...t, id: "d", post: "55" },
    ],
    [
      { id: "x", name: "X" },
      { id: "z", name: "Z" },
    ],
  );
  assert.deepEqual(
    c.map((x) => x.key),
    ["t:a", "t:c", "t:d", "c:z"],
  );
});
test("inclusive stop bounds, no later counts, last measured interval not reconstructed minutes", () => {
  const o = observe(
    [window],
    [sample(0, 1), sample(10, 600), sample(5, 100), sample(11, 900)],
    [],
    [],
    100 * minute,
  );
  assert.equal(o.points.length, 2);
  assert.equal(o.points.at(-1).views, 600);
  assert.equal(o.pace.rate, 100);
  assert.equal(o.pace.elapsed, 5 * minute);
  assert.equal(o.live, false);
});
test("stale, isolated, sparse, corrected and disconnected points never get velocity", () => {
  const w = { ...window, end: 60 * minute, live: true };
  for (const r of [
    [],
    [sample(60, 1)],
    [sample(1, 100), sample(59, 105)],
    [sample(1, 100), sample(2, 105)],
    [sample(59, 200), sample(60, 198)],
  ])
    assert.equal(observe([w], r, [], [], w.end).pace, null);
  const o = observe(
    [window, { ...window, start: 12 * minute, end: 14 * minute, id: "u" }],
    [sample(9, 200), sample(10, 1), sample(11, 400), sample(12, 500)],
    [],
    [],
    14 * minute,
  );
  assert.equal(o.skipped, 1);
  assert.equal(o.gaps, 1);
  assert.equal(o.points.length, 2);
  assert.equal(o.pace, null);
});
test("all quote events, latest duplicate, pre-session context and no inferred proof", () => {
  const rows = Array.from({ length: 722 }, (_, i) => quote(i + 1, 2, 3));
  const o = observe(
    [window],
    [],
    [
      ...rows,
      quote(1, 2, 6),
      quote(888, 0, 2),
      quote(999, 2, 12),
      quote(777, 2, 6, "other"),
    ],
    members(board),
    window.end,
  );
  assert.equal(o.events.length, 723);
  assert.equal(o.events.find((e) => e.id === "1").views, 300);
  assert.equal(o.events.filter((e) => e.verified).length, 1);
  assert.equal(o.events.filter((e) => e.inWindow).length, 722);
  assert.equal(totals(terms, board).done, 0);
});
const src = stripTypeScriptTypes(
  readFileSync(new URL("../app/api/command/route.ts", import.meta.url), "utf8"),
)
  .replace(/^import [^;]*;/gm, "")
  .replace(/^export /gm, "");
function fake(auth = true, missing = false) {
  const t = {
    id: "t",
    postId: "44",
    campaignId: "x",
    label: null,
    status: "stopped",
    startedAt: new Date(minute),
    stoppedAt: new Date(window.end),
    intervalSec: 60,
    post: { account: { username: "demo" } },
  };
  const calls = [];
  const prisma = {
    liveTracker: {
      findMany: async (args) => {
        calls.push("read");
        assert.ok(!args.select.shareToken);
        return [
          t,
          { ...t, id: "old" },
          { ...t, id: "separate", campaignId: "y" },
        ];
      },
    },
    campaign: {
      findMany: async () =>
        ["x", "y", "z"].map((id) => ({ id, name: id, startDate: new Date(0) })),
    },
    campaignExecution: {
      findUnique: async () => {
        if (missing) throw Error("hidden database error");
        return {
          snapshot: JSON.stringify(snapshot),
          zone: "UTC",
          board: JSON.stringify(board),
        };
      },
    },
    post: {
      findUnique: async () => ({
        postedAt: new Date(0),
        text: "Sample",
        account: { username: "demo" },
      }),
    },
    postSnapshot: {
      findMany: async (args) => {
        assert.equal(+args.where.OR[0].capturedAt.lte, window.end);
        return [];
      },
    },
    liveQuote: {
      findMany: async (args) => {
        assert.deepEqual(args.where.trackerId.in, ["t", "old"]);
        return [];
      },
    },
  };
  const get = new Function(
    "requireUser",
    "prisma",
    "initialize",
    "totals",
    "members",
    "groupChoices",
    "observe",
    src + ";return GET",
  )(
    async () =>
      auth
        ? { email: "tester@example.invalid" }
        : { error: new Response(null, { status: 401 }) },
    prisma,
    initialize,
    totals,
    members,
    groupChoices,
    observe,
  );
  return {
    calls,
    read: (q) => get(new Request("https://app.invalid/api/command?" + q)),
  };
}
test("auth before database reads and invalid requests fail closed", async () => {
  const f = fake(false);
  assert.equal((await f.read("")).status, 401);
  assert.equal(f.calls.length, 0);
  assert.equal((await fake().read("tracker=t&campaign=x")).status, 400);
  assert.equal((await fake().read("tracker=absent")).status, 404);
});
test("private, no-store, aggregated financials; no member notes, proof URLs or share keys", async () => {
  const r = await fake().read("tracker=old");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  const d = await r.json();
  assert.equal(d.ops.stats.projected, 1200);
  assert.equal(d.ops.stats.profit, 8100);
  assert.equal(d.windows.length, 2);
  assert.doesNotMatch(
    JSON.stringify(d),
    /internal-only|shareToken|x.com|tester@/,
  );
});
test("pre-launch works and missing execution storage never fabricates costs", async () => {
  const d = await (await fake().read("campaign=z")).json();
  assert.equal(d.post, null);
  assert.equal(d.ops.stats.seats, 2);
  const e = await (await fake(true, true).read("tracker=t")).json();
  assert.equal(e.ops, null);
  assert.equal(e.opsUnavailable, true);
  assert.ok(!JSON.stringify(e).includes("hidden database error"));
});
