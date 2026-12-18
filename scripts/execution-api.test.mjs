// No database or provider. Run with the app dependencies on Node 22.13+.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { z } from "zod";
import assert from "node:assert/strict";
import test from "node:test";
import { bookingIssue } from "../lib/studio.ts";
import {
  change,
  initialize,
  launchInstant,
  RuleError,
} from "../lib/execution.ts";
const code = stripTypeScriptTypes(
  readFileSync(
    new URL("../app/api/execution/route.ts", import.meta.url),
    "utf8",
  ),
)
  .replace(/^import [^;]*;/gm, "")
  .replace(/^export /gm, "");
const snapshot = JSON.stringify({
  client: "Demo",
  domain: "product.dev",
  category: "Other",
  margin: 50,
  other: 0,
  tier: { name: "Demo", min: 1, max: 2, fee: 1000, repost: 50 },
  deals: [{ members: [{ handle: "one" }], shared: false, rate: 200 }],
});
function fixture() {
  const state = {
    user: true,
    rate: 200,
    policy: { shared: [] },
    revision: 1,
    events: [],
    stale: false,
    closed: false,
  };
  const run = {
    snapshot,
    campaignId: "test",
    planId: "source",
    zone: "UTC",
    board: JSON.stringify(initialize(JSON.parse(snapshot)).board),
    campaign: { name: "Demo", startDate: new Date() },
    events: [],
  };
  const db = {
    studioPlan: { findUnique: async () => ({ snapshot }) },
    campaign: {
      create: async ({ data }) => {
        if (state.created) throw { code: "P2002" };
        state.created = data;
        return { id: "test" };
      },
    },
    campaignExecution: {
      findUnique: async () => ({ ...run, revision: state.revision }),
      updateMany: async ({ where, data }) => {
        if (state.stale || where.revision !== state.revision)
          return { count: 0 };
        state.revision++;
        run.board = data.board;
        return { count: 1 };
      },
    },
    liveQuote: {
      findMany: async ({ where }) => {
        assert.equal(where.tracker.campaignId, "test");
        return [
          { authorUsername: "ONE", tweetId: "1234" },
          { authorUsername: "other", tweetId: "4567" },
        ];
      },
    },
    account: {
      findMany: async () => [{ username: "one", rateQuoteTweet: state.rate }],
    },
    executionEvent: { create: async ({ data }) => state.events.push(data) },
    $transaction: async (f) => f(db),
  };
  const routes = new Function(
    "z",
    "prisma",
    "requireUser",
    "settings",
    "bookingIssue",
    "change",
    "initialize",
    "launchInstant",
    "RuleError",
    "revalidateTag",
    "CACHE_TAGS",
    code + ";return {GET,POST,PATCH}",
  )(
    z,
    db,
    async () =>
      state.user
        ? { email: "operator@example.invalid" }
        : { error: new Response(null, { status: 401 }) },
    async () => state.policy,
    bookingIssue,
    change,
    initialize,
    launchInstant,
    RuleError,
    () => {},
    { campaigns: "campaigns" },
  );
  const request = (method, data) =>
    routes[method](
      new Request("https://studio.invalid/api/execution?id=test", {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      }),
    );
  return {
    state,
    request,
    edit: (command, revision = state.revision) =>
      request("PATCH", { id: "test", revision, command }),
  };
}
const create = {
  planId: "source",
  approved: true,
  name: "Demo",
  local: "2027-01-01T10:00",
  zone: "UTC",
};
test("auth, approval, immutable snapshot and duplicate prevention", async () => {
  const { state, request } = fixture();
  state.user = false;
  for (const m of ["POST", "GET", "PATCH"])
    assert.equal((await request(m)).status, 401);
  state.user = true;
  for (const c of [
    { ...create, approved: false },
    { ...create, snapshot: "override" },
  ])
    assert.equal((await request("POST", c)).status, 400);
  assert.equal((await request("POST", create)).status, 201);
  assert.equal(state.created.execution.create.snapshot, snapshot);
  assert.equal((await request("POST", create)).status, 409);
});
test("detected activity remains separate from manual proof", async () => {
  const { request } = fixture();
  const { run } = await (await request("GET")).json();
  assert.deepEqual(run.detected, { one: ["1234"] });
  assert.equal(run.board.deals[0].members[0].quote, "");
  assert.equal(run.board.deals[0].members[0].status, "Pending");
});
test("stale writes, forged prices, holds and atomic audit", async () => {
  const { state, edit } = fixture();
  const check = { kind: "terms", handle: "one", checked: true };
  assert.equal((await edit({ ...check, rate: 10 })).status, 400);
  state.rate = 300;
  assert.equal((await edit(check)).status, 422);
  state.rate = 200;
  state.policy.booking = { one: "review" };
  assert.equal((await edit(check)).status, 422);
  state.policy.booking = {};
  state.stale = true;
  assert.equal((await edit(check)).status, 409);
  assert.equal(state.events.length, 0);
  state.stale = false;
  assert.equal((await edit(check)).status, 200);
  assert.equal((await edit(check, 1)).status, 409);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].revision, 2);
  state.policy.booking = { one: "unavailable" };
  assert.equal(
    (await edit({ kind: "status", handles: ["one"], status: "Confirmed" }))
      .status,
    422,
  );
  assert.equal(state.events.length, 1);
});
