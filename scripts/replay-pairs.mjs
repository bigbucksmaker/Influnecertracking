// Node 24. Run against a private export. Each test hides two thirds of the
// roster and excludes same-client and later campaigns from the archive.
import { readFileSync } from "node:fs";
import { pairModel, bonus } from "../lib/companions.ts";
import { historyModel } from "../lib/studio.ts";
const archive = JSON.parse(readFileSync(process.argv[2], "utf8"));
const results = [];
for (const test of archive) {
  const train = archive.filter(
    (r) =>
      r.client !== test.client && test.date && r.date && r.date < test.date,
  );
  if (train.length < 10) continue;
  const pool = [
    ...new Set(train.flatMap((r) => Object.keys(r.members))),
  ].sort();
  const names = Object.keys(test.members).sort();
  const history = historyModel(train, test.category, {
    client: test.client,
    aim: names.length,
  });
  const model = pairModel(train);
  for (let fold = 0; fold < 3; fold++) {
    const anchors = new Set(names.filter((_, i) => i % 3 === fold));
    const target = new Set(names.filter((h) => !anchors.has(h)));
    const scores = pool
      .filter((h) => !anchors.has(h))
      .map((h) => {
        const base = history.evidence(h).points;
        const links = model.links(h, anchors);
        return {
          h,
          base,
          pairs: base + bonus(links),
          eligible: !!links.length,
        };
      });
    function hits(key, k) {
      return [...scores]
        .sort((a, b) => b[key] - a[key])
        .slice(0, k)
        .filter((s) => target.has(s.h)).length;
    }
    results.push({
      name: test.title,
      fold,
      slots: target.size,
      base: hits("base", target.size),
      pairs: hits("pairs", target.size),
      top5: hits("base", 5),
      pair5: hits("pairs", 5),
      eligible: scores.filter((s) => s.eligible).length,
    });
  }
}
console.log(JSON.stringify(results));
