import { z } from "zod";
import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { initialize, RuleError, type Board } from "@/lib/execution";
import { blockers, CLOSE_SUMMARY } from "@/lib/settlement";

const request = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
    revision: z.number().int().positive().max(2147483646),
    attest: z.literal(true),
  })
  .strict();
const error = (message: string, status: number) =>
  Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
const conflict = () =>
  error("Campaign changed. Reload and review before attesting.", 409);

export async function POST(req: Request) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return error("Same-origin request required.", 403);
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return error("Expected JSON.", 415);
  const parsed = request.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return error("Check campaign, revision and explicit attestation.", 400);
  const { id: campaignId, revision, attest } = parsed.data;
  try {
    return await prisma.$transaction(async (tx) => {
      const run = await tx.campaignExecution.findUnique({
        where: { campaignId },
        include: {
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
          events: { where: { revision }, select: { summary: true } },
        },
      });
      if (!run) return error("Campaign execution not found.", 404);
      if (run.revision !== revision) return conflict();
      if (run.events[0]?.summary === CLOSE_SUMMARY)
        return error("This revision is already reconciled.", 409);
      if (!(run.campaign.startDate.getTime() < Date.now()))
        return error("Wait until after launch to reconcile.", 422);
      if (run.campaign.liveTrackers.length)
        return error("Stop active campaign tracking before closeout.", 422);
      const { terms, board: original } = initialize(JSON.parse(run.snapshot));
      const board: Board = JSON.parse(run.board);
      const [issue] = blockers(terms, board);
      if (issue) return error(issue, 422);
      // Execution permits solo substitutions, never removing deals or changing bundles.
      if (
        original.deals.length !== board.deals.length ||
        original.deals.some((d, i) => {
          const current = board.deals[i];
          return (
            d.members.length !== current.members.length ||
            (d.members.length > 1 &&
              (d.rate !== current.rate ||
                d.members.some(
                  (m, j) => m.handle !== current.members[j].handle,
                )))
          );
        })
      )
        return error("Review agreements against the saved roster.", 422);

      const updated = await tx.campaignExecution.updateMany({
        where: {
          campaignId,
          revision,
          campaign: {
            startDate: run.campaign.startDate,
            liveTrackers: { none: { status: "live", stoppedAt: null } },
          },
        },
        data: { revision: { increment: 1 } },
      });
      if (!updated.count) return conflict();
      await tx.executionEvent.create({
        data: {
          campaignId,
          revision: revision + 1,
          actor: gate.email,
          summary: CLOSE_SUMMARY,
          payload: JSON.stringify({
            kind: "settlement",
            attest,
            reviewedRevision: revision,
            fee: terms.fee,
            supplierCost: terms.repost,
            expenses: board.expenses,
            deals: board.deals.map(({ rate, paid, termsChecked, members }) => ({
              rate,
              paid,
              termsChecked,
              members: members.map(({ handle, status, quote, comment }) => ({
                handle,
                status,
                quote,
                comment,
              })),
            })),
          }),
        },
      });
      return Response.json(
        { ok: true },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    });
  } catch (e) {
    if (e instanceof RuleError) return error(e.message, 422);
    if (
      e &&
      typeof e === "object" &&
      "code" in e &&
      (e.code === "P2002" || e.code === "P2034")
    )
      return conflict();
    return error("Closeout unavailable. Reload before retrying.", 503);
  }
}
