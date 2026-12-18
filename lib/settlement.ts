import type { Board, Terms } from "./execution";

// Stable audit marker. Only a match at the current execution revision counts.
export const CLOSE_SUMMARY =
  "Financial closeout · manually verified actual client fee, supplier cost, agreement terms, proof, payments and other costs.";

function money(value: unknown, min = 0) {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= 10_000_000
  );
}

// Match execution's X permalink rules, comparing post IDs rather than URLs.
const post =
  /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{0,19})\/?(?:\?[^\s#]*)?$/i;

export function blockers(terms: Terms, board: Board): string[] {
  const issues = new Set<string>();
  if (
    !money(terms.fee, 1) ||
    !money(terms.repost) ||
    !money(terms.reserve) ||
    !money(terms.originalSpend, 1)
  )
    issues.add(
      "Check saved fee, supplier cost and planned amounts in whole USD.",
    );
  if (!money(board?.expenses))
    issues.add("Enter actual other costs in whole USD, including zero.");
  if (!Array.isArray(board?.deals) || !board.deals.length)
    return [...issues, "Missing agreements. Review the execution board."];

  const ids = new Set<string>(),
    handles = new Set<string>();
  for (const deal of board.deals) {
    if (
      !Array.isArray(deal?.members) ||
      !deal.members.length ||
      !deal.members.every(
        (m) =>
          typeof m?.handle === "string" && /^[a-z0-9_]{1,15}$/.test(m.handle),
      )
    ) {
      issues.add("Check agreement membership.");
      continue;
    }
    const label = deal.members.map((m) => `@${m.handle}`).join(" + ");
    for (const m of deal.members) {
      if (handles.has(m.handle)) issues.add(`Duplicate creator @${m.handle}.`);
      handles.add(m.handle);
    }
    if (!money(deal.rate, 1) || !money(deal.paid))
      issues.add(`${label}: check rate and payment in whole USD.`);
    if (deal.members.every((m) => m.status === "Declined")) {
      if (deal.paid !== 0 || deal.members.some((m) => m.quote || m.comment))
        issues.add(
          `${label}: declined agreements cannot have payments or proof.`,
        );
      continue;
    }
    if (!deal.members.every((m) => m.status === "Confirmed")) {
      issues.add(`${label}: confirm or decline the entire agreement.`);
      continue;
    }
    if (deal.termsChecked !== true)
      issues.add(`${label}: check agreement terms.`);
    if (deal.paid !== deal.rate)
      issues.add(`${label}: reconcile payment to the full rate.`);
    for (const m of deal.members) {
      for (const kind of ["quote", "comment"] as const) {
        const url = m[kind];
        const match = typeof url === "string" && post.exec(url);
        if (!match || match[1].toLowerCase() !== m.handle)
          issues.add(`@${m.handle}: verify ${kind} proof.`);
        else if (ids.has(match[2]))
          issues.add("Each deliverable needs a distinct post ID.");
        else ids.add(match[2]);
      }
    }
  }
  return [...issues];
}
