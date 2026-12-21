// Reports describe observed counters, not a distribution of credit.
// Preserve legacy data in storage; do not display or train on legacy per-creator estimates.
import { prisma } from "./db";
import { evidence } from "./session-evidence";
import { median } from "./stats";
import type { SignalCounts } from "./x-algo";
const MIN_MS = 60000;
export interface QuoteImpactView {
  quoteTweetId: string;
  authorUsername: string;
  isRoster: boolean;
  qtPostedAt: string;
  qtViews: number;
  attributedViews: number;
  creditShare: number | null; // share of all attributed views (0..1)
  transferRate: number | null; // main-post views per view on this QT
  clusterId: string | null;
  clusterSize: number;
  method: "regression" | "cluster-split" | "window";
  kernel: "real" | "synthetic";
  prePaceVpm: number; // cluster-level, display only
  postPaceVpm: number;
  upliftPct: number | null;
  contested: boolean;
  insufficientData?: boolean;
}

export interface AttributionSummary {
  gridMinutes: number;
  totalViewsGained: number;
  baselineViews: number; // organic decay's share
  excessViews: number; // above baseline
  attributedViews: number; // regression-assigned to QTs
  unattributedExcess: number; // surges no kernel explains
  r2: number; // regression fit on the excess curve
  realKernels: number;
  syntheticKernels: number;
}

// ---------------------------------------------------------------------------
// Attribution pipeline
// ---------------------------------------------------------------------------

export async function computeAttribution(trackerId: string): Promise<{
  impacts: QuoteImpactView[];
  summary: AttributionSummary | null;
}> {
  const rows = await prisma.liveQuote.findMany({ where: { trackerId } });
  return {
    impacts: rows.map((q) => emptyImpact(q, "window", true)),
    summary: null,
  };
}

function emptyImpact(
  q: {
    tweetId: string;
    authorUsername: string;
    isRoster: boolean;
    postedAt: Date;
    views: number;
  },
  method: QuoteImpactView["method"],
  insufficient: boolean,
): QuoteImpactView {
  return {
    quoteTweetId: q.tweetId,
    authorUsername: q.authorUsername,
    isRoster: q.isRoster,
    qtPostedAt: q.postedAt.toISOString(),
    qtViews: q.views,
    attributedViews: 0,
    creditShare: null,
    transferRate: null,
    clusterId: null,
    clusterSize: 1,
    method,
    kernel: "synthetic",
    prePaceVpm: 0,
    postPaceVpm: 0,
    upliftPct: null,
    contested: false,
    insufficientData: insufficient,
  };
}

export interface AmplifierProfile {
  username: string;
  isRoster: boolean;
  launches: number;
  qts: number;
  totalAttributedViews: number;
  medianTransferRate: number | null; // main-post views per QT view
  medianUpliftPct: number | null; // legacy display metric
  cleanMeasurements: number;
}

export async function getAmplifierProfiles(
  usernames?: string[],
): Promise<AmplifierProfile[]> {
  let rows: Awaited<ReturnType<typeof prisma.quoteImpact.findMany>>;
  try {
    rows = await prisma.quoteImpact.findMany({
      where: usernames?.length ? { authorUsername: { in: usernames } } : {},
    });
  } catch {
    return [];
  }
  const byAuthor = new Map<string, typeof rows>();
  for (const r of rows) {
    const arr = byAuthor.get(r.authorUsername) ?? [];
    arr.push(r);
    byAuthor.set(r.authorUsername, arr);
  }
  const out: AmplifierProfile[] = [];
  for (const [username, list] of byAuthor) {
    const transfers = list
      .map((r) => r.transferRate)
      .filter((x): x is number => x != null);
    const uplifts = list
      .filter((r) => !r.contested && r.upliftPct != null)
      .map((r) => r.upliftPct as number);
    out.push({
      username,
      isRoster: list.some((r) => r.isRoster),
      launches: new Set(list.map((r) => r.trackerId)).size,
      qts: list.length,
      totalAttributedViews: list.reduce(
        (s, r) => s + (r.attributedViews || r.excessViews),
        0,
      ),
      medianTransferRate: transfers.length
        ? Math.round(median(transfers) * 1000) / 1000
        : null,
      medianUpliftPct: uplifts.length
        ? Math.round(median(uplifts) * 1000) / 1000
        : null,
      cleanMeasurements: list.filter((r) => r.method === "regression").length,
    });
  }
  return out.sort((a, b) => b.totalAttributedViews - a.totalAttributedViews);
}

// ---------------------------------------------------------------------------
// Report assembly + narrative
// ---------------------------------------------------------------------------

export interface LaunchStats {
  observed?: ReturnType<typeof evidence>;
  counters?: SignalCounts;
  label: string;
  author: string;
  postText: string;
  postUrl: string | null;
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  startViews: number;
  endViews: number;
  viewsGained: number;
  endEngagements: number;
  peakPaceVpm: number;
  peakPaceAt: string | null;
  avgPaceVpm: number;
  qtCount: number;
  rosterQtCount: number;
  qtTotalViews: number;
  rosterAttributedViews: number;
  attribution: AttributionSummary | null;
  /** Engagement gained over the window, split by signal — counted the way the
   *  ranker values it (see lib/x-algo.ts; relativities are directional). */
  signalMix:
    | (SignalCounts & { weightedScore: number; weightedReplyShare: number })
    | null;
  impacts: QuoteImpactView[];
  profiles: AmplifierProfile[];
  series: { t: string; views: number; engagements: number }[];
  qtMarkers: { t: string; username: string; isRoster: boolean }[];
}

export interface LaunchNarrative {
  headline: string;
  summary: string;
  keyMoments: string[];
  amplifierInsights: string[];
  recommendations: string[];
}

export async function generateLaunchReport(
  trackerId: string,
  createdBy?: string | null,
): Promise<{ reportId: string } | { error: string }> {
  const tracker = await prisma.liveTracker.findUnique({
    where: { id: trackerId },
    include: {
      post: {
        select: {
          id: true,
          url: true,
          text: true,
          account: { select: { username: true } },
        },
      },
    },
  });
  if (!tracker) return { error: "Tracker not found" };

  const windowStart = tracker.startedAt;
  const windowEnd = tracker.stoppedAt ?? new Date();

  const snapsRaw = await prisma.postSnapshot.findMany({
    where: {
      postId: tracker.postId,
      capturedAt: { gte: windowStart, lte: windowEnd },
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
    },
  });
  // Provider-glitch guard: drop rows where views collapse >50% below the
  // running max (transient zeros) — they poison peak pace, gained deltas,
  // and the report curve.
  let runMax = 0;
  const snaps = snapsRaw.filter((s) => {
    if (runMax > 100 && s.viewCount < runMax * 0.5) return false;
    runMax = Math.max(runMax, s.viewCount);
    return true;
  });
  if (snaps.length < 2) {
    return {
      error:
        "Not enough tracked data yet — let it tick for a few minutes first.",
    };
  }

  const quotes = await prisma.liveQuote.findMany({
    where: { trackerId },
    orderBy: { postedAt: "desc" },
  });
  const impacts = quotes.map((q) => emptyImpact(q, "window", true));
  const observed = evidence(snaps, tracker.intervalSec);
  const first = snaps[0];
  const last = snaps[snaps.length - 1];
  const durationMin = Math.max(
    1,
    Math.round(
      (last.capturedAt.getTime() - first.capturedAt.getTime()) / MIN_MS,
    ),
  );

  const counters = {
    likes: last.likeCount - first.likeCount,
    retweets: last.retweetCount - first.retweetCount,
    replies: last.replyCount - first.replyCount,
    quotes: last.quoteCount - first.quoteCount,
  };
  const stats: LaunchStats = {
    label: tracker.label ?? `@${tracker.post.account.username} launch`,
    author: tracker.post.account.username,
    postText: tracker.post.text.slice(0, 280),
    postUrl: tracker.post.url,
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    durationMin,
    startViews: first.viewCount,
    endViews: last.viewCount,
    viewsGained: last.viewCount - first.viewCount,
    endEngagements: last.engagements,
    peakPaceVpm: observed.peak ?? 0,
    peakPaceAt: observed.at,
    observed,
    counters,
    avgPaceVpm: Math.round((last.viewCount - first.viewCount) / durationMin),
    qtCount: quotes.length,
    rosterQtCount: quotes.filter((q) => q.isRoster).length,
    qtTotalViews: quotes.reduce((s, q) => s + q.views, 0),
    rosterAttributedViews: 0,
    attribution: null,
    signalMix: null,
    impacts,
    profiles: [],
    series: snaps.map((s) => ({
      t: s.capturedAt.toISOString(),
      views: s.viewCount,
      engagements: s.engagements,
    })),
    qtMarkers: quotes.map((q) => ({
      t: q.postedAt.toISOString(),
      username: q.authorUsername,
      isRoster: q.isRoster,
    })),
  };

  const narrative: LaunchNarrative = {
    headline: `${stats.label}: ${stats.viewsGained.toLocaleString("en-US")} net view change`,
    summary: `${snaps.length} readings over ${durationMin} minutes. ${observed.closeIntervals} of ${snaps.length - 1} intervals met the sampling threshold. ${quotes.length} quote posts found in this session.`,
    keyMoments: [],
    amplifierInsights: [],
    recommendations: [],
  };
  const report = await prisma.launchReport.create({
    data: {
      trackerId,
      createdBy: createdBy ?? null,
      windowStart,
      windowEnd,
      headline: narrative.headline,
      statsJson: JSON.stringify(stats),
      narrativeJson: narrative ? JSON.stringify(narrative) : "",
    },
  });
  return { reportId: report.id };
}

export interface LaunchReportView {
  id: string;
  trackerId: string;
  createdBy: string | null;
  createdAt: string;
  headline: string;
  stats: LaunchStats;
  narrative: LaunchNarrative | null;
}

export async function getLaunchReport(
  reportId: string,
): Promise<LaunchReportView | null> {
  const r = await prisma.launchReport.findUnique({ where: { id: reportId } });
  if (!r) return null;
  let stats: LaunchStats;
  try {
    stats = JSON.parse(r.statsJson) as LaunchStats;
  } catch {
    return null;
  }
  let narrative: LaunchNarrative | null = null;
  if (r.narrativeJson) {
    try {
      narrative = JSON.parse(r.narrativeJson) as LaunchNarrative;
    } catch {
      narrative = null;
    }
  }
  return {
    id: r.id,
    trackerId: r.trackerId,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
    headline: stats.observed
      ? r.headline
      : `${stats.label} · archived observations`,
    stats,
    narrative: stats.observed ? narrative : null,
  };
}

export async function listLaunchReports(trackerId: string) {
  try {
    const rows = await prisma.launchReport.findMany({
      where: { trackerId },
      orderBy: { createdAt: "desc" },
      select: { id: true, headline: true, createdAt: true, createdBy: true },
    });
    return rows.map((r) => ({
      ...r,
      headline: `Session report · ${r.createdAt.toISOString().slice(0, 16)} UTC`,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}
