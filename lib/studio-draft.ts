import type { Snapshot, Tier } from "./studio";

// `other` is the existing snapshot/API field for reserved direct costs.
export const DEFAULT_RESERVE = 500;
export type Roster = Omit<Snapshot, "tier" | "margin" | "other">;

export function priceDraft(
  roster: Roster,
  tier: Tier,
  margin: number,
  other: number,
): Snapshot {
  return { ...roster, tier, margin, other };
}

export function validTerms(tier: Tier, margin: number, reserve: number) {
  return (
    Number.isInteger(tier.fee) &&
    tier.fee > 0 &&
    tier.fee <= 10000000 &&
    Number.isInteger(margin) &&
    margin >= 0 &&
    margin <= 100 &&
    Number.isInteger(reserve) &&
    reserve >= 0 &&
    reserve <= 10000000
  );
}

// `room` comes from the same budget() used by the API and allocator.
export function draftIssue(s: Snapshot, room: number) {
  if (!validTerms(s.tier, s.margin, s.other) || !Number.isFinite(room))
    return "Enter a positive fee and a nonnegative reserve in whole dollars (up to $10,000,000).";
  const cost = s.deals.reduce((sum, d) => sum + d.rate, 0);
  if (cost > room)
    return `Over budget by $${(cost - room).toLocaleString("en-US")}. Remove picks or adjust the financial terms.`;
  const members = s.deals.flatMap((d) => d.members);
  if (members.length < s.tier.min || members.length > s.tier.max)
    return `Choose ${s.tier.min} to ${s.tier.max} creators for this package.`;
  if (
    new Set(members.map((m) => m.handle)).size !== members.length ||
    members.some(
      (m) =>
        !/^[a-z0-9_]{1,15}$/.test(m.handle) ||
        !Number.isFinite(m.score) ||
        m.reason.length > 300,
    ) ||
    s.deals.some(
      (d) =>
        !d.members.length ||
        d.shared !== d.members.length > 1 ||
        !Number.isInteger(d.rate) ||
        d.rate <= 0 ||
        d.rate > 1000000,
    )
  )
    return "Check creator handles, bundle membership and whole-dollar rates.";
  return "";
}

function cell(value: string | number) {
  if (typeof value === "number") return String(value);
  // Quote delimiters and neutralize formulas even after leading whitespace/control characters.
  const line = value.replace(/[\u0000-\u001f\u007f]/g, " ");
  const prefix = /^[\s\u200b]*[=+\-@＝＋－＠]/u.test(line) ? "'" : "";
  return `"${prefix}${line.replaceAll('"', '""')}"`;
}

export function rosterCsv(s: Snapshot, room: number) {
  const issue = draftIssue(s, room);
  if (issue) throw Error(issue);
  const rows: (string | number)[][] = [
    [
      "Client",
      "Website",
      "Category",
      "Package",
      "Deal ID",
      "Agreement",
      "Handle",
      "Profile",
      "Deal cost USD (once)",
      "Reason",
      "Fee USD (once)",
      "Reposts USD (once)",
      "Reserve USD (once)",
      "Target margin %",
      "Creator budget USD (once)",
    ],
  ];
  s.deals.forEach((deal, i) =>
    deal.members.forEach((member, j) => {
      rows.push([
        s.client,
        s.domain,
        s.category,
        s.tier.name,
        i + 1,
        deal.shared ? "Shared" : "Individual",
        member.handle,
        `https://x.com/${member.handle}`,
        j === 0 ? deal.rate : "",
        member.reason,
        ...(i === 0 && j === 0
          ? [s.tier.fee, s.tier.repost, s.other, s.margin, room]
          : ["", "", "", "", ""]),
      ]);
    }),
  );
  return (
    "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}
