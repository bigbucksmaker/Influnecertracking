import { z } from "zod";
export const scopes = [
  "creators:read",
  "campaigns:read",
  "launches:read",
  "reports:client",
  "finance:read",
] as const;
export type Scope = (typeof scopes)[number];
const fields = {
  query: {
    type: "string",
    maxLength: 64,
    description: "Creator name, handle or tag. Empty lists the directory.",
  },
  handle: { type: "string", pattern: "^@?[A-Za-z0-9_]{1,15}$" },
  campaign: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" },
  tracker: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" },
  other: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" },
  limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
  offset: { type: "integer", minimum: 0, maximum: 20000, default: 0 },
};
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const validation = {
  handle: z
    .string()
    .regex(/^@?[A-Za-z0-9_]{1,15}$/)
    .transform((x) => x.replace(/^@/, "").toLowerCase()),
  query: z.string().trim().max(64).default(""),
  campaign: id,
  tracker: id,
  other: id,
  limit: z.number().int().min(1).max(50).default(20),
  offset: z.number().int().min(0).max(20000).default(0),
};
function entry(
  name: string,
  scope: Scope,
  description: string,
  ...keys: (keyof typeof fields)[]
) {
  return {
    scope,
    parse: z
      .object(Object.fromEntries(keys.map((k) => [k, validation[k]])))
      .strict(),
    tool: {
      name,
      description,
      inputSchema: {
        type: "object" as const,
        properties: Object.fromEntries(keys.map((k) => [k, fields[k]])),
        required: keys.filter((k) => !["offset", "limit", "query"].includes(k)),
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
  };
}
export const catalog = [
  entry(
    "search_creators",
    "creators:read",
    "Search the creator directory without rates.",
    "query",
    "limit",
    "offset",
  ),
  entry(
    "get_creator",
    "creators:read",
    "Inspect one creator profile and recorded audience.",
    "handle",
  ),
  entry(
    "get_creator_performance",
    "creators:read",
    "Summarize a sample of stored creator posts. Not campaign attribution.",
    "handle",
  ),
  entry(
    "list_campaigns",
    "campaigns:read",
    "List internal campaigns. Names may identify clients.",
    "limit",
    "offset",
  ),
  entry(
    "get_campaign",
    "campaigns:read",
    "Read one campaign and linked tracker references.",
    "campaign",
  ),
  entry(
    "get_delivery_status",
    "campaigns:read",
    "Read execution status and recorded proof flags. Missing evidence is not proof of failure.",
    "campaign",
  ),
  entry(
    "list_launches",
    "launches:read",
    "Find tracker IDs for monitored X posts.",
    "limit",
    "offset",
  ),
  entry(
    "get_launch_performance",
    "launches:read",
    "Observed post counters across matching tracker sessions, without causal claims.",
    "tracker",
  ),
  entry(
    "get_launch_timeline",
    "launches:read",
    "Page through recorded observations, respecting breaks.",
    "tracker",
    "limit",
    "offset",
  ),
  entry(
    "compare_launches",
    "launches:read",
    "Compare two tracked posts. Observation windows may differ.",
    "tracker",
    "other",
  ),
  entry(
    "get_client_report",
    "reports:client",
    "Client-safe metrics for a stopped post. Review before sharing. Does not send anything.",
    "tracker",
  ),
  entry(
    "get_campaign_economics",
    "finance:read",
    "Internal USD totals only. Projected and signed-off results are distinct.",
    "campaign",
  ),
];
