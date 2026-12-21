import test from "node:test";
import assert from "node:assert/strict";
import { readDirectoryWith } from "../lib/mcp/directory";

// Only the injected synthetic delegates can run. No DB import or connection.
function reader(fake: object) {
  return (tool: string, args: Record<string, unknown>) =>
    readDirectoryWith(
      fake as Parameters<typeof readDirectoryWith>[0],
      tool,
      args,
    );
}
const capturedAt = new Date("2025-02-03T04:05:06Z");
const page = { limit: 1, offset: 3 };
const account = {
  id: "private",
  username: "a_b",
  description: "private",
  ratePost: 500,
  snapshots: [{ followers: 0, capturedAt, source: "private" }],
};

test("handle search is literal, bounded and projects only the latest public counters", async () => {
  const read = reader({
    account: {
      findMany(q: {
        skip: number;
        take: number;
        where: unknown;
        select: unknown;
      }) {
        assert.equal(q.skip, 3);
        assert.equal(q.take, 2);
        assert.deepEqual((q.where as { OR: unknown[] }).OR[0], {
          username: { contains: "A\\_B", mode: "insensitive" },
        });
        assert.doesNotMatch(
          JSON.stringify(q.select),
          /description|rate|addedBy/,
        );
        return [account, account];
      },
      findUnique: () => account,
    },
  });
  const item = {
    handle: "a_b",
    followers: 0,
    capturedAt: capturedAt.toISOString(),
  };
  assert.deepEqual(await read("search_creators", { ...page, query: "@A_B" }), {
    items: [item],
    nextOffset: 4,
  });
  assert.deepEqual(await read("get_creator", { handle: "@A_B" }), item);
});

test("performance filters before limiting, aggregates one point per post and preserves missing data", async () => {
  const points = [0, 16].map((viewCount) => ({
    text: "private",
    snapshots: [{ viewCount, engagements: 1, capturedAt }],
  }));
  const read = reader({
    account: { findUnique: () => account },
    post: {
      findMany(q: {
        where: unknown;
        take: number;
        select: { snapshots: { take: number } };
      }) {
        assert.deepEqual(q.where, {
          accountId: "private",
          isReply: false,
          commissioned: false,
          snapshots: { some: {} },
        });
        assert.equal(q.take, 30);
        assert.equal(q.select.snapshots.take, 1);
        return points;
      },
    },
  });
  for (const n of [2, 0]) {
    const data = (await read("get_creator_performance", {
      handle: "a_b",
    })) as Record<string, unknown>;
    assert.equal(data.sampleSize, n);
    assert.equal(data.meanViews, n ? 8 : null);
    assert.equal(data.latestCapture, n ? capturedAt.toISOString() : null);
    assert.doesNotMatch(JSON.stringify(data), /private/);
    points.length = 0;
  }
});

test("campaign reads give provisional QA hint and tracker linkage, not confidential fields", async () => {
  const row = {
    id: "c1",
    name: "Launch QA",
    client: "private",
    startDate: capturedAt,
    endDate: null,
    status: "active",
    _count: { placements: 4 },
    liveTrackers: [{ id: "t1", shareToken: "private" }],
  };
  const read = reader({
    campaign: { findMany: () => [row], findUnique: () => row },
  });
  const data = (await read("get_campaign", { campaign: "c1" })) as Record<
    string,
    unknown
  >;
  assert.match(String(data.qaHint), /provisional/);
  assert.deepEqual(data.trackerIds, ["t1"]);
  assert.doesNotMatch(JSON.stringify(data), /private/);
  assert.deepEqual(await read("list_campaigns", page), {
    items: [data],
    nextOffset: null,
  });
  row.name = "private@example.org";
  assert.doesNotMatch(
    JSON.stringify(await read("get_campaign", { campaign: "c1" })),
    /private/,
  );
});

test("only distinct recorded proof counts; absent or damaged boards are not zero delivery", async () => {
  const members = [
    {
      handle: "a",
      quote: "https://x.com/a/status/1",
      comment: "https://x.com/a/status/2",
      note: "private",
    },
    {
      handle: "b",
      quote: "",
      comment: "https://x.com/b/status/3",
      status: "Confirmed",
    },
  ];
  const get = (board?: string) =>
    reader({
      campaign: { findUnique: () => ({ execution: board ? { board } : null }) },
    })("get_delivery_status", { campaign: "c1" });
  const board = () =>
    JSON.stringify({
      deals: [{ rate: 500, members }],
      detected: { b: ["private"] },
    });
  const data = (await get(board())) as Record<string, unknown>;
  assert.equal(data.deliveredCount, 1);
  assert.deepEqual(data.members, [
    {
      handle: "a",
      status: null,
      quoteRecorded: true,
      commentRecorded: true,
      delivered: true,
    },
    {
      handle: "b",
      status: "Confirmed",
      quoteRecorded: false,
      commentRecorded: true,
      delivered: false,
    },
  ]);
  assert.doesNotMatch(JSON.stringify(data), /private|https|500/);
  members[0].quote = members[0].comment;
  for (const value of [undefined, "{private", board()])
    assert.deepEqual(await get(value), { campaignId: "c1", available: false });
});

test("rejects unbounded or malformed reads before querying", async () => {
  const read = reader({});
  await assert.rejects(
    read("list_campaigns", { ...page, limit: -1 }),
    /Invalid/,
  );
  await assert.rejects(
    read("search_creators", { ...page, query: "x".repeat(65) }),
    /Invalid/,
  );
  await assert.rejects(read("get_campaign", { campaign: {} }), /Invalid/);
  await assert.rejects(
    read("get_creator", { handle: "name@example.org" }),
    /Invalid/,
  );
  await assert.rejects(read("other", {}), /Unknown/);
});
