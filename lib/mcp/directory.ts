import type { Prisma } from "@prisma/client";

type Database = Pick<
  typeof import("@/lib/db").prisma,
  "account" | "post" | "campaign"
>;
type Args = Record<string, unknown>;
const handlePattern = /^[a-z0-9_]{1,15}$/;
const invalid = () => {
  throw new Error("Invalid directory arguments");
};
const missing = { found: false };

function page({ limit, offset }: Args) {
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
    return invalid();
  return { skip: offset, take: limit + 1 };
}
function results<T, U>(
  rows: T[],
  p: ReturnType<typeof page>,
  project: (row: T) => U,
) {
  const limit = p.take - 1;
  return {
    items: rows.slice(0, limit).map(project),
    nextOffset: rows.length > limit ? p.skip + limit : null,
  };
}
function username(value: unknown) {
  if (typeof value !== "string") return invalid();
  const h = value.trim().replace(/^@/, "").toLowerCase();
  if (!handlePattern.test(h)) return invalid();
  return h;
}
const creatorSelect = {
  username: true,
  snapshots: {
    take: 1,
    orderBy: { capturedAt: "desc" },
    select: { capturedAt: true, followers: true },
  },
} satisfies Prisma.AccountSelect;
function creator(
  row: Prisma.AccountGetPayload<{ select: typeof creatorSelect }>,
) {
  const point = row.snapshots[0];
  return {
    handle: username(row.username),
    followers: point?.followers ?? null,
    capturedAt: point?.capturedAt.toISOString() ?? null,
  };
}
const campaignSelect = {
  id: true,
  name: true,
  status: true,
  startDate: true,
  endDate: true,
  liveTrackers: {
    take: 21,
    orderBy: [{ startedAt: "desc" }, { id: "asc" }],
    select: { id: true },
  },
  _count: { select: { placements: true } },
} satisfies Prisma.CampaignSelect;
function campaign(
  row: Prisma.CampaignGetPayload<{ select: typeof campaignSelect }>,
) {
  // Withhold the entire title if it resembles contact, link or commercial data.
  const unsafe =
    /[@$€£¥:\/\\]|\w\.\w|\b(?:usd|eur|gbp|cpm|rate|fee|price|budget|spend)\b|[\x00-\x1f]/i;
  const possibleQA =
    /(?:^|[^a-z])(?:qa|test|demo|sandbox|fixture|smoke)(?:[^a-z]|$)/i.test(
      row.name,
    );
  return {
    id: row.id,
    title: unsafe.test(row.name) ? null : row.name.slice(0, 160),
    qaHint: possibleQA ? "Possible QA (provisional, title only)" : null,
    status: ["active", "closed"].includes(row.status) ? row.status : null,
    startDate: row.startDate.toISOString(),
    endDate: row.endDate?.toISOString() ?? null,
    placementCount: row._count.placements,
    trackerIds: row.liveTrackers.slice(0, 20).map((t) => t.id),
    trackersTruncated: row.liveTrackers.length > 20,
  };
}

// The board is a single private JSON column. Never spread it, return parsing
// errors, or use confirmation, placements or automatic detections as proof.
function delivery(raw: string) {
  const unavailable = { available: false };
  if (raw.length > 1000000) return unavailable;
  try {
    const { deals } = JSON.parse(raw);
    if (!Array.isArray(deals) || !deals.length || deals.length > 500)
      return unavailable;
    const seen = new Set<string>(),
      ids = new Set<string>();
    const members = [];
    for (const deal of deals) {
      if (!Array.isArray(deal?.members) || !deal.members.length)
        return unavailable;
      for (const m of deal.members) {
        const handle = username(m.handle);
        if (seen.has(handle) || seen.size >= 500) return unavailable;
        seen.add(handle);
        const proof = (value: unknown) => {
          if (value === "") return false;
          const match =
            typeof value === "string" &&
            /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/([1-9]\d{0,19})\/?(?:\?[^\s#]*)?$/i.exec(
              value,
            );
          if (!match || match[1].toLowerCase() !== handle || ids.has(match[2]))
            return invalid();
          ids.add(match[2]);
          return true;
        };
        const quoteRecorded = proof(m.quote),
          commentRecorded = proof(m.comment);
        const status = [
          "Pending",
          "Contacted",
          "Confirmed",
          "Declined",
        ].includes(m.status)
          ? m.status
          : null;
        members.push({
          handle,
          status,
          quoteRecorded,
          commentRecorded,
          delivered: quoteRecorded && commentRecorded,
        });
      }
    }
    return {
      available: true,
      basis:
        "Both quote and comment proof recorded; not independently verified.",
      memberCount: members.length,
      deliveredCount: members.filter((m) => m.delivered).length,
      members,
    };
  } catch {
    return unavailable;
  }
}

export async function readDirectoryWith(
  db: Database,
  tool: string,
  args: Args,
): Promise<unknown> {
  switch (tool) {
    case "search_creators": {
      const p = page(args);
      if (
        typeof args.query !== "string" ||
        args.query.length > 64 ||
        args.query.includes("\0")
      )
        return invalid();
      // Match names and tags but never copy those free-form fields to the result.
      const query = args.query
        .trim()
        .replace(/^@/, "")
        .replace(/[\\%_]/g, "\\$&");
      const filter = { contains: query, mode: "insensitive" as const };
      const rows = await db.account.findMany({
        ...p,
        orderBy: { username: "asc" },
        where: query
          ? {
              OR: [
                { username: filter },
                { displayName: filter },
                { tags: { some: { tag: { name: filter } } } },
              ],
            }
          : {},
        select: creatorSelect,
      });
      return results(rows, p, creator);
    }
    case "get_creator": {
      const handle = username(args.handle);
      const row = await db.account.findUnique({
        where: { username: handle },
        select: creatorSelect,
      });
      return row ? creator(row) : missing;
    }
    case "get_creator_performance": {
      const handle = username(args.handle);
      const account = await db.account.findUnique({
        where: { username: handle },
        select: { id: true },
      });
      if (!account) return missing;
      const rows = await db.post.findMany({
        where: {
          accountId: account.id,
          isReply: false,
          commissioned: false,
          snapshots: { some: {} },
        },
        orderBy: [{ postedAt: "desc" }, { id: "desc" }],
        take: 30,
        select: {
          snapshots: {
            take: 1,
            orderBy: { capturedAt: "desc" },
            select: { viewCount: true, engagements: true, capturedAt: true },
          },
        },
      });
      const points = rows.flatMap((row) => row.snapshots.slice(0, 1));
      const times = points.map((p) => p.capturedAt.toISOString()).sort();
      const mean = (key: "viewCount" | "engagements") =>
        points.length
          ? points.reduce((sum, p) => sum + p[key], 0) / points.length
          : null;
      return {
        handle,
        sample:
          "Up to 30 newest non-reply posts marked non-commissioned with snapshots; latest snapshot per post, regardless of age.",
        sampleSize: points.length,
        earliestCapture: times[0] ?? null,
        latestCapture: times.at(-1) ?? null,
        meanViews: mean("viewCount"),
        meanEngagements: mean("engagements"),
      };
    }
    case "list_campaigns": {
      const p = page(args);
      const rows = await db.campaign.findMany({
        ...p,
        orderBy: [{ startDate: "desc" }, { id: "asc" }],
        select: campaignSelect,
      });
      return results(rows, p, campaign);
    }
    case "get_campaign":
    case "get_delivery_status": {
      const id = args.campaign;
      if (typeof id !== "string" || !/^[a-z0-9_-]{1,80}$/i.test(id))
        return invalid();
      if (tool === "get_campaign") {
        const row = await db.campaign.findUnique({
          where: { id },
          select: campaignSelect,
        });
        return row ? campaign(row) : missing;
      }
      const row = await db.campaign.findUnique({
        where: { id },
        select: { execution: { select: { board: true } } },
      });
      if (!row) return missing;
      return {
        campaignId: id,
        ...(row.execution
          ? delivery(row.execution.board)
          : { available: false }),
      };
    }
    default:
      throw new Error("Unknown directory tool");
  }
}

export async function directoryRead(
  tool: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { prisma } = await import("@/lib/db");
  return readDirectoryWith(prisma, tool, args);
}
