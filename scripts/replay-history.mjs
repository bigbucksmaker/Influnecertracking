// Run with Node 24 and a private history file outside the source tree.
// Evaluate creator retrieval only: no current prices, attribution or eligibility.
import { readFileSync } from "node:fs";
import { historyModel } from "../lib/studio.ts";
const lists = JSON.parse(readFileSync(process.argv[2], "utf8"));
for (const chronological of [true, false]) {
  const totals = {
    tested: 0,
    slots: 0,
    frequency: 0,
    history: 0,
    wins: 0,
    ties: 0,
    losses: 0,
  };
  for (const test of lists) {
    const train = lists.filter(
      (t) =>
        t.client !== test.client &&
        (!chronological || (t.date && test.date && t.date < test.date)),
    );
    if (train.length < 10) continue;
    const target = new Set(Object.keys(test.members));
    const counts = new Map();
    for (const r of train)
      for (const h of Object.keys(r.members))
        counts.set(h, (counts.get(h) || 0) + 1);
    const model = historyModel(train, test.category, {
      aim: target.size,
      client: test.client,
    });
    const hits = (score) =>
      [...counts.keys()]
        .sort()
        .map((h) => [h, score(h)])
        .sort((a, b) => b[1] - a[1])
        .slice(0, target.size)
        .filter(([h]) => target.has(h)).length;
    const baseline = hits((h) => counts.get(h)),
      result = hits((h) => model.evidence(h).points);
    totals.tested++;
    totals.slots += target.size;
    totals.frequency += baseline;
    totals.history += result;
    totals[
      result > baseline ? "wins" : result < baseline ? "losses" : "ties"
    ]++;
  }
  console.log(
    chronological ? "Earlier campaigns, other clients" : "All other clients",
    totals,
  );
}
