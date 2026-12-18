// Run with Node 22.13+ and the project's zod dependency. No external services.
import assert from "node:assert/strict";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { bookingIssue, budget, categories, reasons } from "../lib/studio.ts";
function source(path) {
  return stripTypeScriptTypes(
    readFileSync(new URL(path, import.meta.url), "utf8"),
  )
    .replace(/^import .*$/gm, "")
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
const provider = () => ({
  messages: {
    create: async (p) => {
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
  "budget",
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
  budget,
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
