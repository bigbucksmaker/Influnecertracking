import { z } from "zod";
import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { bookingIssue } from "@/lib/studio";
import { settings } from "@/lib/studio-config";
import {
  change,
  initialize,
  launchInstant,
  RuleError,
  type Board,
  type Run,
} from "@/lib/execution";
import { revalidateTag } from "next/cache";
import { CACHE_TAGS } from "@/lib/cache";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  handle = z.string().regex(/^[a-z0-9_]{1,15}$/),
  money = z.number().int().min(0).max(10000000);
const url = z.string().trim().max(500);
const command = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("status"),
      handles: z
        .array(handle)
        .min(1)
        .max(200)
        .refine((a) => a.length === new Set(a).size),
      status: z.enum(["Pending", "Contacted", "Confirmed", "Declined"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("proof"),
      handle,
      quote: url,
      comment: url,
      note: z.string().trim().max(1000),
    })
    .strict(),
  z.object({ kind: z.literal("terms"), handle, checked: z.boolean() }).strict(),
  z.object({ kind: z.literal("payment"), handle, paid: money }).strict(),
  z.object({ kind: z.literal("expense"), expenses: money.nullable() }).strict(),
  z
    .object({
      kind: z.literal("replace"),
      handle,
      replacement: handle,
      rate: money.positive().max(1000000),
    })
    .strict(),
]);
const create = z
  .object({
    planId: id,
    name: z.string().trim().min(1).max(120),
    local: z.string().max(16),
    zone: z.string().max(80).min(1),
    approved: z.literal(true),
  })
  .strict();
const edit = z
  .object({ id, revision: z.number().int().positive(), command })
  .strict();
const reply = (x: unknown, status = 200) =>
  Response.json(x, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
function failure(e: unknown) {
  if (e instanceof RuleError) return reply({ error: e.message }, 422);
  const code = e && typeof e === "object" && "code" in e ? e.code : null;
  if (code === "P2002" || code === "P2034")
    return reply(
      {
        error:
          "Already created or changed by another team member. Reload before continuing.",
      },
      409,
    );
  if (code === "P2021" || code === "P2022")
    return reply(
      {
        error:
          "Campaign execution storage is not installed yet. Studio and saved versions are unchanged.",
      },
      503,
    );
  return reply(
    { error: "Execution storage unavailable. Refresh before retrying." },
    503,
  );
}
export async function GET(req: Request) {
  const user = await requireUser();
  if ("error" in user) return user.error;
  const q = new URL(req.url).searchParams;
  try {
    const selected = q.get("id"),
      source = q.get("plan");
    if (selected) {
      const run = await prisma.campaignExecution.findUnique({
        where: { campaignId: id.parse(selected) },
        include: {
          campaign: { select: { name: true, startDate: true } },
          events: {
            orderBy: { revision: "desc" },
            take: 30,
            select: { actor: true, at: true, summary: true },
          },
        },
      });
      if (!run) return reply({ error: "Execution not found." }, 404);
      const { terms } = initialize(JSON.parse(run.snapshot));
      const board: Board = JSON.parse(run.board);
      const handles = new Set(
        board.deals.flatMap((d) => d.members.map((m) => m.handle)),
      );
      const quotes = await prisma.liveQuote.findMany({
        where: {
          tracker: { campaignId: selected },
          authorUsername: { in: [...handles], mode: "insensitive" },
        },
        select: { tweetId: true, authorUsername: true },
        distinct: ["tweetId"],
        orderBy: { postedAt: "desc" },
      });
      const detected: Run["detected"] = Object.create(null);
      for (const row of quotes) {
        const h = row.authorUsername.toLowerCase();
        if (handles.has(h) && /^\d+$/.test(row.tweetId))
          (detected[h] ??= []).push(row.tweetId);
      }
      const data: Run = {
        id: selected,
        name: run.campaign.name,
        planId: run.planId,
        launch: run.campaign.startDate.toISOString(),
        zone: run.zone,
        revision: run.revision,
        terms,
        board,
        detected,
        history: run.events.map((x) => ({ ...x, at: x.at.toISOString() })),
      };
      return reply({ run: data });
    }
    if (source) {
      const plan = await prisma.studioPlan.findUnique({
        where: { id: id.parse(source) },
        select: { snapshot: true, execution: { select: { campaignId: true } } },
      });
      if (!plan) return reply({ error: "Saved version not found." }, 404);
      const { terms, board } = initialize(JSON.parse(plan.snapshot));
      return reply({ terms, board, existing: plan.execution?.campaignId });
    }
    const items = await prisma.campaignExecution.findMany({
      orderBy: [{ updatedAt: "desc" }, { campaignId: "asc" }],
      select: {
        campaignId: true,
        planId: true,
        zone: true,
        campaign: { select: { name: true, startDate: true, client: true } },
      },
    });
    return reply({ items });
  } catch (e) {
    return failure(e);
  }
}
async function write(req: Request, creating: boolean) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply({ error: "Expected JSON." }, 415);
  const body = await req.json().catch(() => null);
  try {
    if (creating) {
      const parsed = create.safeParse(body);
      if (!parsed.success)
        return reply({ error: "Check name, launch and approval." }, 400);
      const { planId, name, local, zone } = parsed.data;
      const startDate = launchInstant(local, zone);
      const plan = await prisma.studioPlan.findUnique({
        where: { id: planId },
      });
      if (!plan) return reply({ error: "Version not found." }, 404);
      const { terms, board } = initialize(JSON.parse(plan.snapshot));
      const campaign = await prisma.campaign.create({
        data: {
          client: terms.client,
          name,
          startDate,
          createdBy: gate.email,
          execution: {
            create: {
              plan: { connect: { id: planId } },
              zone,
              board: JSON.stringify(board),
              snapshot: plan.snapshot,
              events: {
                create: {
                  revision: 1,
                  actor: gate.email,
                  summary:
                    "Campaign opened from saved roster. No creators contacted.",
                  payload: JSON.stringify(parsed.data),
                },
              },
            },
          },
        },
        select: { id: true },
      });
      revalidateTag(CACHE_TAGS.campaigns);
      return reply(campaign, 201);
    }
    const parsed = edit.safeParse(body);
    if (!parsed.success)
      return reply(
        {
          error:
            "Check fields, whole USD amounts and note length (1,000 characters max).",
        },
        400,
      );
    const { id: campaignId, revision, command: action } = parsed.data;
    const current = await prisma.campaignExecution.findUnique({
      where: { campaignId },
    });
    if (!current) return reply({ error: "Campaign not found." }, 404);
    const conflict = () =>
      reply(
        {
          error: "Another edit was saved. Reload to review the latest changes.",
        },
        409,
      );
    if (current.revision !== revision) return conflict();
    const { terms } = initialize(JSON.parse(current.snapshot));
    const { board, review, summary } = change(
      terms,
      JSON.parse(current.board),
      action,
    );
    if (review.length) {
      const policy = await settings();
      if (!policy) throw new RuleError("Studio policy unavailable.");
      const names = review.flatMap((d) => d.members.map((m) => m.handle));
      const accounts = await prisma.account.findMany({
        where: { username: { in: names }, status: "active" },
        select: { username: true, rateQuoteTweet: true },
      });
      if (accounts.length !== names.length)
        throw new RuleError("Check active directory membership.");
      for (const deal of review) {
        const hs = deal.members.map((m) => m.handle);
        const issue = bookingIssue(policy, hs, deal.rate);
        if (issue) throw new RuleError(issue);
        if (
          hs.length === 1 &&
          accounts.find((x) => x.username === hs[0])?.rateQuoteTweet !==
            deal.rate
        )
          throw new RuleError(`Check the current quote for @${hs[0]}.`);
      }
    }
    const ok = await prisma.$transaction(async (tx) => {
      const result = await tx.campaignExecution.updateMany({
        where: { campaignId, revision },
        data: { revision: { increment: 1 }, board: JSON.stringify(board) },
      });
      if (!result.count) return false;
      await tx.executionEvent.create({
        data: {
          campaignId,
          revision: revision + 1,
          actor: gate.email,
          summary,
          payload: JSON.stringify(action),
        },
      });
      return true;
    });
    return ok ? reply({ revision: revision + 1 }) : conflict();
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  return write(req, true);
}
export async function PATCH(req: Request) {
  return write(req, false);
}
