import { prisma } from "@/lib/db";
import { groupChoices, observe, type Window } from "@/lib/command";
import { initialize, totals, type Board } from "@/lib/execution";
import { blockers, CLOSE_SUMMARY } from "@/lib/settlement";

const MAX_TRACKERS = 5000,
  MAX_WINDOWS = 100,
  MAX_READINGS = 10000;
const authorSelect = { account: { select: { username: true } } } as const;

function id(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9_-]{1,80}$/i.test(value))
    throw new Error("Invalid identifier.");
  return value;
}

function bounded<T>(rows: T[], max: number) {
  if (rows.length > max) throw new Error("Launch exceeds read limit.");
  return rows;
}

function page<T>(rows: T[], args: Record<string, unknown>) {
  const { limit, offset } = args;
  if (
    typeof limit !== "number" ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    typeof offset !== "number" ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 10000
  )
    throw new Error("Invalid page.");
  return {
    items: rows.slice(offset, offset + limit),
    total: rows.length,
    offset,
    limit,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
  };
}

async function list(args: Record<string, unknown>) {
  // Page after grouping: restarts belong to one launch even across page boundaries.
  const rows = bounded(
    await prisma.liveTracker.findMany({
      orderBy: [{ status: "asc" }, { startedAt: "desc" }, { id: "asc" }],
      take: MAX_TRACKERS + 1,
      select: {
        id: true,
        postId: true,
        campaignId: true,
        status: true,
        startedAt: true,
        stoppedAt: true,
        post: { select: authorSelect },
      },
    }),
    MAX_TRACKERS,
  );
  const choices = groupChoices(
    rows.map((t) => ({
      id: t.id,
      post: t.postId,
      campaign: t.campaignId,
      label: "",
      active: t.status === "live" && !t.stoppedAt,
    })),
    [],
  );
  const index = new Map(rows.map((t) => ["t:" + t.id, t]));
  return page(
    choices.map((c) => {
      const t = index.get(c.key)!;
      return {
        tracker: t.id,
        author: t.post.account.username,
        post: t.postId,
        live: c.active,
        startedAt: +t.startedAt,
        stoppedAt: t.stoppedAt ? +t.stoppedAt : null,
      };
    }),
    args,
  );
}

async function readPost(tracker: string, now: number, stoppedOnly = false) {
  const key = await prisma.liveTracker.findUnique({
    where: { id: tracker },
    select: { postId: true, campaignId: true },
  });
  if (!key) throw new Error("Launch unavailable.");
  const tracks = bounded(
    await prisma.liveTracker.findMany({
      where: { postId: key.postId, campaignId: key.campaignId },
      take: MAX_WINDOWS + 1,
      select: {
        id: true,
        startedAt: true,
        stoppedAt: true,
        status: true,
        intervalSec: true,
        post: { select: authorSelect },
      },
    }),
    MAX_WINDOWS,
  );
  const selected = tracks.find((t) => t.id === tracker);
  if (
    !selected ||
    (stoppedOnly &&
      tracks.some(
        (t) =>
          t.status !== "stopped" ||
          !t.stoppedAt ||
          +t.stoppedAt > now ||
          t.stoppedAt < t.startedAt,
      ))
  )
    throw new Error("Launch unavailable.");
  const windows: Window[] = tracks.map((t) => ({
    id: t.id,
    start: +t.startedAt,
    end: Math.min(
      now,
      t.stoppedAt?.getTime() ?? (t.status === "live" ? now : +t.startedAt),
    ),
    live: t.status === "live" && !t.stoppedAt,
    interval: t.intervalSec,
    checked: null,
  }));
  const series = bounded(
    await prisma.postSnapshot.findMany({
      take: MAX_READINGS + 1,
      where: {
        postId: key.postId,
        OR: windows.map((w) => ({
          capturedAt: { gte: new Date(w.start), lte: new Date(w.end) },
        })),
      },
      orderBy: { capturedAt: "asc" },
      select: {
        capturedAt: true,
        viewCount: true,
        engagements: true,
        likeCount: true,
        replyCount: true,
        retweetCount: true,
        quoteCount: true,
        bookmarkCount: true,
      },
    }),
    MAX_READINGS,
  );
  // Main-post counters only. No amplification feed, roster matching or execution reads.
  const { points, gaps, skipped, live, stale, pace } = observe(
    windows,
    series.map((s) => ({
      at: +s.capturedAt,
      views: s.viewCount,
      engagements: s.engagements,
      likes: s.likeCount,
      replies: s.replyCount,
      reposts: s.retweetCount,
      quotes: s.quoteCount,
      bookmarks: s.bookmarkCount,
    })),
    [],
    [],
    now,
  );
  return {
    points,
    windows,
    summary: {
      tracker,
      post: key.postId,
      author: selected.post.account.username,
      live,
      stale,
      gaps,
      skipped,
      pace,
      samples: points.length,
      latest: points.at(-1) ?? null,
    },
  };
}

async function economics(campaignId: string) {
  const row = await prisma.campaignExecution.findUnique({
    where: { campaignId },
    select: {
      snapshot: true,
      board: true,
      revision: true,
      campaign: {
        select: {
          startDate: true,
          liveTrackers: {
            where: { status: "live", stoppedAt: null },
            take: 1,
            select: { id: true },
          },
        },
      },
      events: {
        take: 1,
        orderBy: { revision: "desc" },
        select: { revision: true, summary: true },
      },
    },
  });
  if (!row || row.snapshot.length > 2_000_000 || row.board.length > 2_000_000)
    throw new Error("Economics unavailable.");
  try {
    const { terms } = initialize(JSON.parse(row.snapshot));
    const board: Board = JSON.parse(row.board);
    const stats = totals(terms, board);
    const e = row.events[0];
    const reconciled =
      +row.campaign.startDate < Date.now() &&
      !row.campaign.liveTrackers.length &&
      e?.revision === row.revision &&
      e.summary === CLOSE_SUMMARY &&
      !blockers(terms, board).length;
    const amounts = {
      fee: terms.fee,
      supplier: terms.repost,
      other: board.expenses ?? terms.reserve,
      creatorSpend: stats.projected,
      paid: stats.paid,
      due: stats.due,
      profit: stats.profit,
    };
    if (
      !Object.values(amounts).every(Number.isSafeInteger) ||
      !Number.isFinite(stats.margin)
    )
      throw new Error();
    return {
      status: reconciled ? "reconciled" : "projected",
      currency: "USD",
      otherBasis: board.expenses === null ? "reserve" : "entered",
      ...amounts,
      marginPercent: stats.margin,
    };
  } catch {
    // Parsing/validation errors can include private snapshot data.
    throw new Error("Economics unavailable.");
  }
}

export async function launchRead(
  tool: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const now = Date.now();
  switch (tool) {
    case "list_launches":
      return list(args);
    case "get_launch_performance":
      return (await readPost(id(args.tracker), now)).summary;
    case "get_launch_timeline": {
      const { summary, points } = await readPost(id(args.tracker), now);
      return { ...summary, ...page(points, args) };
    }
    case "compare_launches": {
      const a = id(args.tracker),
        b = id(args.other);
      const [left, right] = await Promise.all([
        readPost(a, now),
        readPost(b, now),
      ]);
      if (left.windows.some((w) => w.id === b))
        throw new Error("Choose distinct launches.");
      const x = left.summary.latest,
        y = right.summary.latest;
      return {
        left: left.summary,
        right: right.summary,
        leftMinusRight:
          x && y
            ? {
                views: x.views - y.views,
                engagements: x.engagements - y.engagements,
              }
            : null,
      };
    }
    case "get_client_report": {
      const {
        summary: { latest, author },
      } = await readPost(id(args.tracker), now, true);
      if (!latest) throw new Error("Launch unavailable.");
      const { views, likes, reposts, replies, quotes, bookmarks, engagements } =
        latest;
      return {
        author,
        views,
        likes,
        reposts,
        replies,
        quotes,
        bookmarks,
        engagements,
      };
    }
    case "get_campaign_economics":
      return economics(id(args.campaign));
    default:
      throw new Error("Unknown tool.");
  }
}
