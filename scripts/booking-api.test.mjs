// Run with Node 22.13+ and the project's zod dependency. No external services.
import assert from "node:assert/strict";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { allowance,maxCreatorBudget,needsOverride,objectives } from "../lib/studio-limits.ts";
import { bookingIssue, categories, reasons } from "../lib/studio.ts";
function source(path) {
  return stripTypeScriptTypes(
    readFileSync(new URL(path, import.meta.url), "utf8"),
  )
    .replace(/^import [^;]*;/gm, "")
    .replace(/^export /gm, "");
}
const { tier, schema } = new Function(
  "z",
  source("../lib/studio-config.ts") + ";return {tier,schema}",
)(z);
const pack = { name: "test", fee: 1000, repost: 10, min: 1, max: 2, aim: 1 };
const policy = schema.parse({
  tiers: [pack],
  margins: { min: 10, max: 70, initial: 55 },
  signals: {},
  hardware: [],
  shared: [],
  booking: { one: 100 },
  requireApproval: true,
});
const snapshot = {
  client: "Sample",
  domain: "product.dev",
  category: "Software",
  tier: pack,
  margin: 55,
  other: 0,
  deals: [
    {
      shared: false,
      rate: 100,
      members: [{ handle: "one", score: 10, reason: "sample" }],
    },
  ],
};
let saves = 0,
  rate = 100,
  description;
const db = {
  account: {
    findMany: async () => [{ username: "one", rateQuoteTweet: rate }],
  },
  studioPlan: { create: async () => ({ id: String(++saves) }) },
};
let response, failure, sent;
const provider = () => ({
  messages: {
    create: async (p) => {
      sent = p;
      if (failure) throw failure;
      if (response) return response;
      description = JSON.parse(p.messages[0].content).description;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              category: "Software",
              tags: ["Design", "Unknown"],
            }),
          },
        ],
      };
    },
  },
});
const post = new Function(
  "z",
  "requireUser",
  "prisma",
  "tier",
  "settings",
  "bookingIssue",
  "allowance", "maxCreatorBudget", "needsOverride", "objectives",
  "categories",
  "reasons",
  "getAnthropic",
  "NICHE_MODEL",
  source("../app/api/studio/route.ts") + ";return POST",
)(
  z,
  async () => ({ email: "test@example.invalid" }),
  db,
  tier,
  async () => policy,
  bookingIssue,
  allowance,maxCreatorBudget,needsOverride,objectives,
  categories,
  reasons,
  provider,
  "mock",
);
const run = (body = { action: "save", snapshot }) =>
  post(
    new Request("https://studio.invalid/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
assert.equal((await run()).status, 200);
rate = 110;
assert.equal((await run()).status, 409);
rate = 100;
for (const v of ["bundle", "review", "unavailable", "confirm", 95]) {
  policy.booking.one = v;
  assert.equal((await run()).status, 409);
}
delete policy.booking.one;
assert.equal((await run()).status, 409);
assert.equal(saves, 1);
const brief = {
  action: "suggest",
  client: "Sample",
  domain: "product.dev",
  tags: ["Design"],
  description: "A prototype editor for design teams.",
};
assert.deepEqual((await (await run(brief)).json()).tags, ["Design"]);
assert.equal(description, brief.description);
assert.equal(
  (await run({ ...brief, description: "x".repeat(801) })).status,
  400,
);
console.log("Save enforcement, changed rates and manual brief passed");

const input = {
  category: "Software",
  tags: ["Design", "Design"],
  primary: "Design teams",
};
const block = { type: "tool_use", name: "classify_brief", input };
response = { stop_reason: "tool_use", content: [{ type: "thinking" }, block] };
assert.deepEqual(
  await (await run({ ...brief, primary: "Design teams", rates: [999] })).json(),
  { ...input, tags: ["Design"] },
);
assert.equal(sent.tool_choice.name, block.name);
assert.deepEqual(JSON.parse(sent.messages[0].content), {
  client: brief.client,
  domain: brief.domain,
  tags: brief.tags,
  description: brief.description,
  primary: "Design teams",
});
response = {
  stop_reason: "end_turn",
  content: [
    { type: "text", text: "```json\n" + JSON.stringify(input) + "\n```" },
  ],
};
assert.equal((await run(brief)).status, 200);
for (const [content, code] of [
  [[block, block], "BRIEF_FORMAT"],
  [[{ ...block, input: { ...input, tags: ["Imaginary"] } }], "BRIEF_TOPICS"],
  [[{ ...block, input: { ...input, category: "UNKNOWN" } }], "BRIEF_LABELS"],
  [[{ type: "text", text: "not json" }], "BRIEF_JSON"],
]) {
  response = { stop_reason: "end_turn", content };
  const r = await run(brief);
  assert.equal(r.status, 422);
  assert.equal((await r.json()).code, code);
}
response = { stop_reason: "max_tokens" };
assert.equal((await (await run(brief)).json()).code, "BRIEF_TRUNCATED");
for (const [status, code] of [
  [429, "BRIEF_LIMIT"],
  [400, "BRIEF_REJECTED"],
  [503, "BRIEF_UNAVAILABLE"],
]) {
  failure = { status, message: "private provider message" };
  const r = await (await run(brief)).json();
  assert.equal(r.code, code);
  assert.ok(!JSON.stringify(r).includes(failure.message));
}
console.log(
  "Structured classification, privacy, controlled topics and error codes passed",
);
