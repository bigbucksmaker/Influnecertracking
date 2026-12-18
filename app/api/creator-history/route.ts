import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { appearances, quoteIndex } from "@/lib/launch-review";
import type { Board } from "@/lib/execution";
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  const cursor = new URL(req.url).searchParams.get("before");
  if (cursor !== null && !/^[a-z0-9_-]{1,90}$/i.test(cursor))
    return reply({ error: "Invalid page." }, 400);
  try {
    const page = await prisma.campaignExecution.findMany({
      where: cursor ? { campaignId: { lt: cursor } } : {},
      orderBy: { campaignId: "desc" },
      take: 21,
      select: {
        campaignId: true,
        board: true,
        snapshot: true,
        campaign: { select: { name: true, startDate: true } },
        events: {
          where: { summary: { startsWith: "Replaced @" } },
          orderBy: { revision: "asc" },
          select: { payload: true },
        },
      },
    });
    const batch = page.slice(0, 20),
      ids = batch.flatMap((r) =>
        (JSON.parse(r.board) as Board).deals.flatMap((d) =>
          d.members
            .map((m) => m.quote.split("/").pop()?.split("?")[0] || "")
            .filter(Boolean),
        ),
      );
    const quotes = ids.length
      ? await prisma.liveQuote.findMany({
          where: {
            tweetId: { in: ids },
            tracker: { campaignId: { in: batch.map((x) => x.campaignId) } },
          },
          select: {
            tweetId: true,
            authorUsername: true,
            postedAt: true,
            capturedAt: true,
            views: true,
            engagements: true,
            tracker: {
              select: {
                campaignId: true,
                startedAt: true,
                stoppedAt: true,
                status: true,
              },
            },
          },
        })
      : [];
    const index = quoteIndex(quotes, Date.now());
    return reply({
      rows: batch.flatMap((r) => appearances(r, index)),
      before: page.length > 20 ? batch[19].campaignId : null,
    });
  } catch {
    return reply({ error: "Execution history unavailable." }, 503);
  }
}
