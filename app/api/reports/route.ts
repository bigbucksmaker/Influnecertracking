import { GET as command } from "../command/route";
import { prisma } from "@/lib/db";
import { members, type CommandData } from "@/lib/command";
import { initialize, totals, type Board } from "@/lib/execution";
import { blockers, CLOSE_SUMMARY } from "@/lib/settlement";
import type { Review } from "@/lib/launch-review";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request) {
  // Reuse the authenticated command reader and identical session boundaries.
  const result = await command(req);
  if (!result.ok) return result;
  try {
    const data: CommandData = await result.json(),
      id = data.selected?.campaign;
    if (!id || !data.ops) return reply({ data, ledger: null });
    const row = await prisma.campaignExecution.findUnique({
      where: { campaignId: id },
      select: {
        snapshot: true,
        board: true,
        revision: true,
        campaign: {
          select: {
            startDate: true,
            liveTrackers: {
              where: { status: "live", stoppedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
        events: {
          take: 1,
          orderBy: { revision: "desc" },
          select: { revision: true, at: true, summary: true },
        },
      },
    });
    if (!row) return reply({ error: "Reload the campaign." }, 409);
    const b: Board = JSON.parse(row.board),
      { terms } = initialize(JSON.parse(row.snapshot));
    if (
      JSON.stringify(totals(terms, b)) !== JSON.stringify(data.ops.stats) ||
      JSON.stringify(members(b)) !== JSON.stringify(data.ops.members) ||
      b.expenses !== data.ops.expenses
    )
      return reply({ error: "Execution changed. Reload." }, 409);
    const issues = blockers(terms, b);
    if (+row.campaign.startDate >= data.now)
      issues.push("Scheduled launch has not passed.");
    if (row.campaign.liveTrackers.length)
      issues.push("Tracking is still active.");
    const e = row.events[0];
    const signed =
      !issues.length &&
      e?.revision === row.revision &&
      e.summary === CLOSE_SUMMARY
        ? +e.at
        : null;
    const deals = b.deals.map((d) => ({
      handles: d.members.map((m) => "@" + m.handle).join(" + "),
      rate: d.rate,
      paid: d.paid,
      status: d.members.every((m) => m.status === "Declined")
        ? "Declined"
        : d.members.every((m) => m.status === "Confirmed")
          ? d.members.every((m) => m.quote && m.comment)
            ? "Delivered"
            : "Missing evidence"
          : "Unresolved",
    }));
    return reply({
      data,
      ledger: { revision: row.revision, signed, issues, deals },
    } satisfies Review);
  } catch {
    return reply(
      { error: "Report unavailable. Check the execution record." },
      503,
    );
  }
}
