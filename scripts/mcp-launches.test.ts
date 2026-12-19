import { test } from "node:test";
import assert from "node:assert/strict";
import { CLOSE_SUMMARY } from "@/lib/settlement";

const track = (id: string, campaignId: string, start: number) => ({
  id,
  campaignId,
  postId: "123",
  label: "PRIVATE",
  status: "stopped",
  startedAt: new Date(start),
  stoppedAt: new Date(start + 100),
  intervalSec: 60,
  post: { account: { username: "example" }, text: "PRIVATE" },
});
const tracks = [
  track("second", "hidden", 300),
  track("other", "different", 200),
  track("first", "hidden", 0),
];
const readings = [
  [0, 200],
  [50, 10],
  [100, 230],
  [250, 280],
  [300, 320],
  [400, 350],
  [401, 999],
].map(([at, views]) => ({
  capturedAt: new Date(at),
  viewCount: views,
  engagements: 5,
  likeCount: 2,
  replyCount: 1,
  retweetCount: 1,
  quoteCount: 1,
  bookmarkCount: 0,
}));
const deal = {
  members: [
    {
      handle: "private",
      status: "Confirmed",
      quote: "https://x.com/private/status/1",
      comment: "https://x.com/private/status/2",
    },
  ],
  shared: false,
  rate: 100,
  paid: 100,
  termsChecked: true,
};
const execution = {
  snapshot: JSON.stringify({
    tier: { name: "PRIVATE", fee: 500, repost: 50, min: 1, max: 2 },
    other: 30,
    margin: 20,
    deals: [deal],
  }),
  board: JSON.stringify({ expenses: 10, deals: [deal] }),
  revision: 2,
  events: [{ revision: 1, summary: CLOSE_SUMMARY }],
  campaign: { startDate: new Date(0), liveTrackers: [] },
};

// Install a synthetic client before importing db.ts. No database connection or app routes.
const fake = {
  liveTracker: {
    findUnique: ({ where }: { where: { id: string } }) =>
      tracks.find((t) => t.id === where.id),
    findMany: ({
      where,
      take,
    }: {
      where?: { campaignId: string };
      take: number;
    }) => {
      assert.ok(take > 0);
      return tracks
        .filter((t) => !where || where.campaignId === t.campaignId)
        .slice(0, take);
    },
  },
  postSnapshot: {
    // Deliberately include out-of-window samples to exercise observe's own boundaries.
    findMany: ({ take }: { take: number }) => {
      assert.ok(take > 0);
      return readings.slice(0, take);
    },
  },
  campaignExecution: { findUnique: () => execution },
};
const globals = globalThis as typeof globalThis & { prisma?: unknown };
const previous = globals.prisma;
globals.prisma = fake;
const reader = import("../lib/mcp/launches").finally(() => {
  globals.prisma = previous;
});

test("group restarts before paging; never expose private fields", async () => {
  const { launchRead } = await reader;
  const result = await launchRead("list_launches", { limit: 1, offset: 0 });
  assert.deepEqual(result, {
    total: 2,
    offset: 0,
    limit: 1,
    nextOffset: 1,
    items: [
      {
        tracker: "second",
        post: "123",
        author: "example",
        live: false,
        startedAt: 300,
        stoppedAt: 400,
      },
    ],
  });
});

test("inclusive stops, skipped readings and gaps survive pagination", async () => {
  const { launchRead } = await reader;
  const timeline = (await launchRead("get_launch_timeline", {
    tracker: "first",
    offset: 2,
    limit: 1,
  })) as {
    gaps: number;
    skipped: number;
    total: number;
    items: { breakBefore: boolean }[];
    latest: { views: number };
  };
  assert.equal(timeline.total, 4);
  assert.equal(timeline.gaps, 1);
  assert.equal(timeline.skipped, 1);
  assert.equal(timeline.items[0].breakBefore, true);
  assert.equal(timeline.latest.views, 350);
  const summary = await launchRead("get_launch_performance", {
    tracker: "first",
  });
  assert.doesNotMatch(
    JSON.stringify(summary),
    /private|hidden|campaign|label|rateQuoteTweet/i,
  );
  await assert.rejects(
    launchRead("compare_launches", { tracker: "first", other: "second" }),
  );
  const result = (await launchRead("compare_launches", {
    tracker: "first",
    other: "other",
  })) as { leftMinusRight: unknown };
  assert.deepEqual(result.leftMinusRight, { views: 30, engagements: 0 });
});

test("client report is an explicit allowlist and refuses a restarted live launch", async () => {
  const { launchRead } = await reader;
  const report = () => launchRead("get_client_report", { tracker: "first" });
  assert.deepEqual(await report(), {
    author: "example",
    views: 350,
    engagements: 5,
    likes: 2,
    replies: 1,
    reposts: 1,
    quotes: 1,
    bookmarks: 0,
  });
  const original = tracks[0];
  tracks[0] = { ...original, status: "live" };
  try {
    await assert.rejects(report());
  } finally {
    tracks[0] = original;
  }
});

test("reject an oversized series rather than returning partial counters", async () => {
  const { launchRead } = await reader;
  const n = readings.length;
  readings.push(...Array(10000 - n).fill(readings[0]));
  try {
    await assert.doesNotReject(launchRead("get_launch_performance", { tracker: "first" }));
    readings.push(readings[0]);
    await assert.rejects(
      launchRead("get_launch_performance", { tracker: "first" }),
      /limit/,
    );
  } finally {
    readings.length = n;
  }
});

test("finance needs current close marker and valid settlement; no individual records", async () => {
  const { launchRead } = await reader;
  const read = () =>
    launchRead("get_campaign_economics", { campaign: "hidden" });
  const expected = {
    status: "projected",
    currency: "USD",
    fee: 500,
    supplier: 50,
    other: 10,
    otherBasis: "entered",
    creatorSpend: 100,
    paid: 100,
    due: 0,
    profit: 340,
    marginPercent: 68,
  };
  assert.deepEqual(await read(), expected);
  execution.events[0].revision = 2;
  assert.deepEqual(await read(), { ...expected, status: "reconciled" });
  execution.board = JSON.stringify({
    expenses: 10,
    deals: [{ ...deal, termsChecked: false }],
  });
  assert.deepEqual(await read(), expected);
});
