import test from "node:test";
import assert from "node:assert/strict";
import { builderPolicy, privateMatch } from "../lib/private-match";
import type { Policy } from "../lib/studio";
import { rosterCsv } from "../lib/studio-draft";
import { rosterWorkbook } from "../lib/roster-workbook";
const tier = {
  name: "Example",
  min: 1,
  aim: 2,
  max: 4,
  fee: 3000,
  repost: 100,
};
const policy: Policy = {
  tiers: [tier],
  margins: { initial: 55, min: 50, max: 60 },
  hardware: ["first"],
  shared: [],
  signals: { first: "HIDDEN note" },
  history: [
    {
      client: "HIDDEN client",
      title: "HIDDEN cohort",
      category: "Software",
      members: { first: "posted" },
    },
  ],
};
const people = ["Founders", "Developer tools", "Enterprise", "News"].map(
  (tag, i) => ({
    handle: ["first", "second", "third", "fourth"][i],
    rate: 100,
    tags: [tag],
    engagement: 100,
    thin: false,
  }),
);
const run = (goals: Parameters<typeof privateMatch>[7]) =>
  privateMatch(people, policy, "Software", [], [], [], 2, goals);
test("page props, responses, JSON, CSV and workbook omit historical lists, names and signals", async () => {
  const deals = run(["Fundraising", "Demos booked"]);
  const s = {
    client: "Demo",
    domain: "example.invalid",
    deals,
    tier,
    margin: 55,
    other: 10,
    category: "Software",
  };
  const publicPolicy = builderPolicy(policy);
  assert(!("history" in publicPolicy));
  assert.deepEqual(publicPolicy.signals, {});
  assert.deepEqual(publicPolicy.hardware, []);
  for (const data of [
    JSON.stringify(publicPolicy),
    JSON.stringify(s),
    rosterCsv(s, 1200),
    await rosterWorkbook(s, 1200).text(),
  ])
    assert.doesNotMatch(data, /HIDDEN|posted|roster history|cohort/);
  assert(deals[0].members[0].score > deals[1].members[0].score);
});
test("all four objectives influence matching; combining goals blends rather than multiplying boosts", () => {
  const base = run([]);
  const delta = (g: Parameters<typeof run>[0], i: number) =>
    run(g)[i].members[0].score - base[i].members[0].score;
  (
    ["Fundraising", "Signups", "Demos booked", "Brand awareness"] as const
  ).forEach((g, i) => assert(delta([g], i) > 0));
  assert(delta(["Fundraising", "Signups"], 0) < delta(["Fundraising"], 0));
  assert(delta(["Fundraising", "Signups"], 1) > 0);
  assert.equal(delta(["Demos booked"], 0), 0);
});
