import {
  rank,
  type Creator,
  type Policy,
  type Bundle,
  type Decision,
} from "./studio";
import { objectives } from "./studio-limits";
type Goal = (typeof objectives)[number];
const evidence: Record<Goal, RegExp> = {
  Fundraising:
    /\b(venture|vcs?|investors?|investing|founders?|startups?|entrepreneurs?|operators?|funding)\b/i,
  Signups:
    /\b(product|builders?|developers?|apps?|tools?|productivity|makers?|tutorials?|indie|early adopters?)\b/i,
  "Demos booked":
    /\b(b2b|enterprise|sales|leadership|operators?|executives?|cto|ceo|saas|decision makers?|business)\b/i,
  "Brand awareness":
    /\b(media|news|journalis\w*|trends?|culture|creators?|reviewers?|entertainment)\b/i,
};
// Only operational booking fields cross the page boundary. Never serialize the matching corpus.
export function builderPolicy(p: Policy): Policy {
  return {
    tiers: p.tiers,
    margins: p.margins,
    requireApproval: p.requireApproval,
    booking: p.booking,
    agreements: p.agreements?.map(({ rate, handles }, i) => ({
      rate,
      handles,
      vendor: `Agreement ${i + 1}`,
    })),
    signals: {},
    hardware: [],
    shared: Array.from(
      new Set([...p.shared, ...(p.agreements ?? []).flatMap((a) => a.handles)]),
    ),
  };
}
export function privateMatch(
  creators: Creator[],
  p: Policy,
  category: string,
  tags: string[],
  votes: Decision[],
  bundles: Bundle[],
  aim: number,
  goals: Goal[],
) {
  // Do not allow probing named client matches by changing a submitted name or reference.
  const pool = rank(creators, p, category, tags, votes, bundles, {
    client: "",
    aim,
  });
  const map = new Map(creators.map((c) => [c.handle, c]));
  return pool.map((d) => ({
    rate: d.rate,
    shared: d.shared,
    members: d.members.map((m) => {
      const c = map.get(m.handle)!;
      const matches = goals.filter((g) =>
        c.tags.some((t) => evidence[g].test(t)),
      );
      const engagement =
        goals.includes("Brand awareness") && !c.thin
          ? Math.min(6, Math.log2(1 + Math.max(0, c.engagement)) / 2)
          : 0;
      const gain =
        (matches.length * 12 + engagement) / Math.max(1, goals.length);
      const reason = [
        matches.length ? `Objective fit: ${matches.join(", ")}` : "",
        c.tags.some((t) => tags.includes(t)) ? "Product topic match" : "",
        c.thin ? "Limited data" : `Median engagement ${c.engagement}`,
      ]
        .filter(Boolean)
        .join(" / ");
      return {
        handle: m.handle,
        reason,
        score: Math.round((m.score + gain) / 2) * 2,
      };
    }),
  }));
}
