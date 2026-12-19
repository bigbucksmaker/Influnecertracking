-- Review separately in the intended environment. Only needed before enabling MCP.
BEGIN;
CREATE TABLE "McpConnection" (
 "id" TEXT PRIMARY KEY, "owner" TEXT NOT NULL, "revokedAt" TIMESTAMP(3),
 "minute" INTEGER NOT NULL DEFAULT 0, "used" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "McpConnection_owner_idx" ON "McpConnection"("owner");
CREATE TABLE "McpActivity" (
 "id" TEXT PRIMARY KEY, "connectionId" TEXT NOT NULL REFERENCES "McpConnection"("id") ON UPDATE CASCADE ON DELETE CASCADE,
 "operation" TEXT NOT NULL, "result" TEXT NOT NULL, "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "McpActivity_connectionId_at_idx" ON "McpActivity"("connectionId", "at");
COMMIT;
