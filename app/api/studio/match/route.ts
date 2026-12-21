import { z } from "zod";
import { requireUser } from "@/lib/api";
import { settings } from "@/lib/studio-config";
import { prisma } from "@/lib/db";
import { cachedLeaderboard } from "@/lib/cache";
import { categories } from "@/lib/studio";
import { objectives } from "@/lib/studio-limits";
import { privateMatch } from "@/lib/private-match";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const input = z
  .object({
    tier: z.string().max(20),
    aim: z.number().int().min(1).max(200),
    category: z.string().refine((c) => categories.includes(c)),
    tags: z.array(z.string().max(100)).max(250),
    goals: z
      .array(z.enum(objectives))
      .max(4)
      .refine((x) => new Set(x).size === x.length),
    bundles: z
      .array(
        z
          .object({
            rate: z.number().int().positive().max(1000000),
            handles: z
              .array(z.string().regex(/^[a-z0-9_]{1,15}$/))
              .min(2)
              .max(200),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
const reply = (x: unknown, status = 200) =>
  Response.json(x, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(req: Request) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Expected JSON." }, 415);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return reply({ error: "Check objectives and agreement inputs." }, 400);
  const b = parsed.data;
  try {
    const p = await settings(),
      tier = p?.tiers.find((t) => t.name === b.tier);
    if (!p || !tier || b.aim < tier.min || b.aim > tier.max)
      return reply({ error: "Check package and creator count." }, 400);
    const [rows, votes] = await Promise.all([
      cachedLeaderboard(),
      prisma.studioDecision
        .findMany({ orderBy: { updatedAt: "desc" }, take: 1000 })
        .catch(() => []),
    ]);
    const creators = rows
      .filter((c) => c.status === "active")
      .map((c) => ({
        handle: c.username.toLowerCase(),
        rate: c.rateQuoteTweet,
        tags: c.tags,
        engagement: c.medianEng,
        thin: c.lowConfidence,
      }));
    try {
      return reply({
        pool: privateMatch(
          creators,
          p,
          b.category,
          b.tags,
          votes,
          b.bundles,
          b.aim,
          b.goals,
        ),
      });
    } catch {
      return reply(
        {
          error:
            "Check bundle membership, current terms and duplicate handles.",
        },
        422,
      );
    }
  } catch {
    return reply(
      { error: "Matching unavailable. Your draft has not changed." },
      503,
    );
  }
}
