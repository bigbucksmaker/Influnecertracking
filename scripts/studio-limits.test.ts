// Synthetic fixtures only. Run with node --test on Node 22.13+.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { z } from "zod";
// @ts-ignore -- Native Node tests require explicit TS extensions.
import { initialize, change, RuleError } from "../lib/execution.ts";
// @ts-ignore -- Native Node tests require explicit TS extensions.
import * as limits from "../lib/studio-limits.ts";

const tier = { name: "10M", min: 1, max: 2, aim: 1, fee: 1001, high: 1100, repost: 100 };
const member = { handle: "sample", reason: "Prior sample campaign", score: 22 };
const sample = {
  client: "Demo", domain: "demo.invalid", category: "Other",
  tier, margin: 50, other: 50,
  deals: [{ members: [member], rate: 300, shared: false }],
};

test("whole-dollar standard allowance and explicit ceiling", () => {
  assert.equal(limits.allowance(tier, 50, 50), 350);
  assert.equal(limits.needsOverride(tier, 50, 50), false);
  assert.equal(limits.needsOverride(tier, 50, 50, 350), false);
  assert.equal(limits.needsOverride(tier, 50, 50, 351), true);
  assert.equal(limits.needsOverride(tier, 100, 50, 0), true);
  assert.deepEqual(limits.objectives, ["Fundraising", "Signups", "Demos booked", "Brand awareness"]);
});

test("execution enforces the saved ceiling, not just the opening spend", () => {
  for (const creatorBudget of [-1, 0, 299, 300.5, 100001, NaN])
    assert.throws(() => initialize({ ...sample, creatorBudget, overrideApproved: true }), RuleError);
  assert.throws(() => initialize({ ...sample, creatorBudget: 600 }), RuleError);
  const over = { ...sample, deals: [{ ...sample.deals[0], rate: 600 }] };
  assert.throws(() => initialize({ ...over, overrideApproved: true }), RuleError);
  assert.throws(() => initialize({ ...over, creatorBudget: 599, overrideApproved: true }), RuleError);
  assert.equal(initialize({ ...over, creatorBudget: 600, overrideApproved: true }).terms.originalSpend, 600);
});

test("replacement never expands the exception or spends past a lower custom limit", () => {
  function replace(rate: number, expenses: number | null, creatorBudget?: number) {
    const { terms, board } = initialize({ ...sample, creatorBudget, overrideApproved: true });
    board.deals[0].members[0].status = "Declined";
    board.expenses = expenses;
    return change(terms, board, { kind: "replace", handle: member.handle, replacement: "next", rate });
  }
  for (const [limit, expenses, ceiling] of [
    [350, null, undefined], [400, 0, undefined], [310, 0, 310],
    [600, null, 600], [600, 0, 600], [550, 100, 600],
  ] as const) {
    assert.equal(replace(limit, expenses, ceiling).board.deals[0].rate, limit);
    assert.throws(() => replace(limit + 1, expenses, ceiling), RuleError);
  }
});

// As in the execution API tests, evaluate the route with in-memory dependencies.
function fixture() {
  const route = stripTypeScriptTypes(readFileSync(new URL("../app/api/studio/route.ts", import.meta.url), "utf8"))
    .replace(/^import [^;]*;/gm, "").replace(/^export /gm, "");
  const legacy = { ...sample, reference: "Private", historyOn: true, mix: ["Private"] };
  let saved = JSON.stringify(legacy);
  const deps = {
    ...limits, z, tier: z.object({ ...Object.fromEntries(Object.keys(tier).map(k => [k, z.number()])), name: z.string() }),
    categories: [sample.category], reasons: [], bookingIssue: () => null,
    requireUser: async () => ({ email: "test@example.invalid" }),
    settings: async () => ({ tiers: [tier], margins: { min: 30, max: 60 } }),
    prisma: {
      studioPlan: {
        create: async ({ data }: { data: { snapshot: string } }) => { saved = data.snapshot; return { id: "demo" }; },
        findMany: async () => [{ createdAt: new Date(), snapshot: saved, decisions: [] }],
      },
      account: { findMany: async () => [{ username: member.handle, rateQuoteTweet: 300 }] },
      studioDecision: { findMany: async () => [] },
    },
  };
  const { GET, POST } = new Function(...Object.keys(deps), `${route}\nreturn { GET, POST };`)(...Object.values(deps));
  const url = "https://demo.invalid/api/studio";
  return {
    read: async () => (await (await GET(new Request(url))).json()).plans[0].snapshot,
    saved: () => JSON.parse(saved),
    save: async (patch: object, approveOverride?: unknown) => (await POST(new Request(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "save", snapshot: { ...legacy, ...patch }, approveOverride }),
    }))).status,
  };
}

test("server validates fee range, ceiling, and separate explicit approval", async () => {
  const api = fixture();
  for (const fee of [1000, 1101])
    assert.equal(await api.save({ tier: { ...tier, fee, high: 9999 } }, true), 400);
  assert.equal(await api.save({ tier: { ...tier, fee: 1100 } }), 200);
  for (const creatorBudget of [null, -1, 0, 299, 300.5, 100001, "300"])
    assert.equal(await api.save({ creatorBudget }, true), 400);
  const forged = { creatorBudget: 100000, overrideApproved: true };
  for (const approval of [undefined, false, 1, "true"])
    assert.equal(await api.save(forged, approval), 400);
  assert.equal(await api.save({ creatorBudget: 100000 }, true), 200);
  assert.equal((await api.read()).overrideApproved, true);
  assert.equal(await api.save({ overrideApproved: true }), 200);
  assert.equal(api.saved().overrideApproved, undefined);
});

test("legacy reads and new writes discard private evidence; objective fit is allowlisted", async () => {
  const api = fixture();
  const clean = { ...sample, deals: [{ ...sample.deals[0], members: [{ handle: member.handle, reason: "Roster selection" }] }] };
  assert.deepEqual(await api.read(), clean);
  assert.equal(await api.save({}), 200);
  assert.deepEqual(api.saved(), clean);
  for (const objectives of [["Signup"], ["Signups", "Signups"]])
    assert.equal(await api.save({ objectives }), 400);
  assert.equal(await api.save({ description: "x".repeat(801) }), 400);
  for (const [reason, expected] of [
    ["Objective fit: Signups", "Objective fit: Signups"],
    ["Objective fit: Fundraising", "Roster selection"],
    ["Objective fit: Signups, Private", "Roster selection"],
    ["Balanced: 1 relevant topic / Objective fit: Signups, Demos booked / Private", "Objective fit: Signups, Demos booked"],
  ]) {
    const patch = {
      description: "x".repeat(800),
      objectives: ["Signups", "Demos booked"],
      deals: [{ ...sample.deals[0], members: [{ ...member, reason }] }],
    };
    assert.equal(await api.save(patch), 200);
    const s = await api.read();
    assert.equal(s.description, patch.description);
    assert.deepEqual(s.objectives, patch.objectives);
    assert.equal(s.deals[0].members[0].reason, expected);
  }
});
