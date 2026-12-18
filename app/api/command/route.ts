import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { initialize, totals, type Board } from "@/lib/execution";
import {
  members,
  groupChoices,
  observe,
  type CommandData,
  type Operations,
  type Window,
  type Quote,
  type Counter,
} from "@/lib/command";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  const q = new URL(req.url).searchParams,
    track = q.get("tracker"),
    campaign = q.get("campaign");
  if (
    (track !== null && campaign !== null) ||
    [track, campaign].some((x) => x !== null && !/^[a-z0-9_-]{1,90}$/i.test(x))
  )
    return reply({ error: "Choose a single launch." }, 400);
  try {
    const [tracks, campaigns] = await Promise.all([
      prisma.liveTracker.findMany({
        orderBy: [{ status: "asc" }, { startedAt: "desc" }, { id: "asc" }],
        select: {
          id: true,
          campaignId: true,
          postId: true,
          label: true,
          status: true,
          startedAt: true,
          stoppedAt: true,
          lastQuoteCheckAt: true,
          intervalSec: true,
          post: { select: { account: { select: { username: true } } } },
        },
      }),
      prisma.campaign.findMany({
        select: { id: true, name: true, startDate: true },
        orderBy: { startDate: "desc" },
      }),
    ]);
    const now = Date.now();
    const names = new Map(campaigns.map((c) => [c.id, c.name]));
    const choices = groupChoices(
      tracks.map((t) => ({
        id: t.id,
        post: t.postId,
        campaign: t.campaignId,
        label:
          (t.campaignId && names.get(t.campaignId)) ||
          t.label ||
          "@" + t.post.account.username,
        active: t.status === "live" && !t.stoppedAt,
      })),
      campaigns,
    );
    const requested = track ? tracks.find((t) => t.id === track) : undefined;
    const selected =
      (track
        ? choices.find(
            (c) =>
              c.post === requested?.postId &&
              c.campaign === requested?.campaignId,
          )
        : campaign
          ? choices.find((c) => c.campaign === campaign)
          : choices[0]) ?? null;
    if ((track || campaign) && !selected)
      return reply(
        { error: "Launch not found. Choose another campaign or tracker." },
        404,
      );
    const linked = campaigns.find((c) => c.id === selected?.campaign);
    const windows: Window[] = tracks
      .filter(
        (t) =>
          t.postId === selected?.post && t.campaignId === selected?.campaign,
      )
      .map((t) => ({
        id: t.id,
        start: +t.startedAt,
        end: Math.min(
          now,
          t.stoppedAt?.getTime() ?? (t.status === "live" ? now : +t.startedAt),
        ),
        live: t.status === "live" && !t.stoppedAt,
        interval: t.intervalSec,
        checked: t.lastQuoteCheckAt?.getTime() ?? null,
      }));
    let ops: Operations | null = null,
      opsUnavailable = false;
    if (linked) {
      try {
        const row = await prisma.campaignExecution.findUnique({
          where: { campaignId: linked.id },
          select: { snapshot: true, board: true, zone: true },
        });
        if (row) {
          const { terms } = initialize(JSON.parse(row.snapshot));
          const board: Board = JSON.parse(row.board);
          ops = {
            terms,
            zone: row.zone,
            expenses: board.expenses,
            stats: totals(terms, board),
            members: members(board),
          };
        }
      } catch {
        opsUnavailable = true;
      }
    }
    let post: CommandData["post"] = null;
    let readings: Counter[] = [],
      quotes: Quote[] = [];
    if (selected?.post && windows.length) {
      const [main, series, events] = await Promise.all([
        prisma.post.findUnique({
          where: { id: selected.post },
          select: {
            text: true,
            postedAt: true,
            account: { select: { username: true, displayName: true } },
          },
        }),
        prisma.postSnapshot.findMany({
          where: {
            postId: selected.post,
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
            retweetCount: true,
            replyCount: true,
            quoteCount: true,
            bookmarkCount: true,
          },
        }),
        prisma.liveQuote.findMany({
          where: { trackerId: { in: windows.map((w) => w.id) } },
          select: {
            trackerId: true,
            tweetId: true,
            authorUsername: true,
            postedAt: true,
            capturedAt: true,
            views: true,
            engagements: true,
          },
        }),
      ]);
      if (main)
        post = {
          text: main.text,
          published: +main.postedAt,
          author: main.account.username,
          name: main.account.displayName,
        };
      readings = series.map((s) => ({
        at: +s.capturedAt,
        views: s.viewCount,
        engagements: s.engagements,
        likes: s.likeCount,
        replies: s.replyCount,
        reposts: s.retweetCount,
        quotes: s.quoteCount,
        bookmarks: s.bookmarkCount,
      }));
      quotes = events.map((q) => ({
        id: q.tweetId,
        at: +q.postedAt,
        captured: +q.capturedAt,
        tracker: q.trackerId,
        handle: q.authorUsername,
        views: q.views,
        engagements: q.engagements,
      }));
    }
    const data: CommandData = {
      now,
      choices,
      selected,
      windows,
      post,
      launch: linked?.startDate.getTime() ?? null,
      ops,
      opsUnavailable,
      observations: observe(windows, readings, quotes, ops?.members ?? [], now),
    };
    return reply(data);
  } catch {
    return reply(
      {
        error: "Launch data unavailable. Retry without starting a new tracker.",
      },
      503,
    );
  }
}
