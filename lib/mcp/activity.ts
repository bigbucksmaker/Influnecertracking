import { prisma } from "@/lib/db";
import type { Access } from "./access";
export const limit = 60;
export async function reserve(a: Access, operation: string) {
  const minute = Math.floor(Date.now() / 60000);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ used: number }[]>`
 INSERT INTO "McpConnection" ("id","owner","minute","used") VALUES (${a.id},${a.owner},${minute},1)
 ON CONFLICT ("id") DO UPDATE SET "minute"=EXCLUDED."minute", "used"=CASE WHEN "McpConnection"."minute"=EXCLUDED."minute" THEN LEAST("McpConnection"."used"+1,${limit + 1}) ELSE 1 END
 WHERE "McpConnection"."owner"=EXCLUDED."owner" AND "McpConnection"."revokedAt" IS NULL RETURNING "used"`;
    if (!rows.length) return "revoked" as const;
    if (rows[0].used > limit) return "limited" as const;
    const row = await tx.mcpActivity.create({
      data: { connectionId: a.id, operation, result: "Started" },
      select: { id: true },
    });
    return row;
  });
}
export async function finish(id: string, result: string) {
  await prisma.mcpActivity.update({ where: { id }, data: { result } });
}
