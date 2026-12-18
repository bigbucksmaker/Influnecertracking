import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { isAdmin, schema } from "@/lib/studio-config";
import { z } from "zod";
const fail = (status: number, error: string) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  const gate = await requireUser();
  if ("error" in gate) return gate.error;
  if (!isAdmin(gate.email)) return fail(403, "Admin access required");
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return fail(415, "Expected JSON");
  const body = await req.text();
  if (body.length > 250000) return fail(413, "Settings file too large");
  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return fail(400, "Invalid JSON");
  }
  const parsed = z
    .object({ version: z.number().int().nonnegative(), policy: schema })
    .safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(400, `${issue.path.join(".")}: ${issue.message}`);
  }
  const { version, policy } = parsed.data;
  try {
    const latest = await prisma.studioPolicyRevision.findFirst({
      orderBy: { version: "desc" },
      select: { version: true },
    });
    if (version !== (latest?.version ?? 0))
      return fail(409, "Settings changed. Reload before saving.");
    await prisma.studioPolicyRevision.create({
      data: {
        version: version + 1,
        payload: JSON.stringify(policy),
        author: gate.email,
      },
    });
    return Response.json({ version: version + 1 });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "P2002")
      return fail(409, "Another admin saved first. Reload.");
    return fail(503, "Settings unavailable. Check database setup.");
  }
}
