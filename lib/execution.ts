// @ts-ignore -- Native Node execution tests require explicit TS extensions.
import { allowance, maxCreatorBudget, needsOverride } from "./studio-limits.ts";

export type Confirmation = "Pending" | "Contacted" | "Confirmed" | "Declined";
export type Member = {
  handle: string;
  status: Confirmation;
  quote: string;
  comment: string;
  note: string;
};
export type Agreement = {
  rate: number;
  members: Member[];
  paid: number;
  termsChecked: boolean;
};
export type Board = { deals: Agreement[]; expenses: number | null };
export type Terms = {
  originalSpend: number;
  creatorBudget?: number;
  overrideApproved?: boolean;
  client: string;
  domain: string;
  category: string;
  target: string;
  fee: number;
  repost: number;
  reserve: number;
  margin: number;
};
export type Run = {
  id: string;
  name: string;
  planId: string;
  launch: string;
  zone: string;
  revision: number;
  terms: Terms;
  board: Board;
  detected: Record<string, string[]>;
  history: { actor: string; at: string; summary: string }[];
};
export type Command =
  | { kind: "status"; handles: string[]; status: Confirmation }
  | {
      kind: "proof";
      handle: string;
      quote: string;
      comment: string;
      note: string;
    }
  | { kind: "terms"; handle: string; checked: boolean }
  | { kind: "payment"; handle: string; paid: number }
  | { kind: "expense"; expenses: number | null }
  | { kind: "replace"; handle: string; replacement: string; rate: number };
export const delivered = (m: Member) => !!(m.quote && m.comment);
export function totals(t: Terms, b: Board) {
  let planned = 0,
    confirmed = 0,
    complete = 0,
    paid = 0,
    seats = 0,
    accepted = 0,
    done = 0,
    declined = 0,
    projected = 0,
    due = 0;
  for (const d of b.deals) {
    planned += d.rate;
    paid += d.paid;
    seats += d.members.length;
    accepted += d.members.filter((m) => m.status === "Confirmed").length;
    done += d.members.filter(delivered).length;
    declined += d.members.filter((m) => m.status === "Declined").length;
    if (!d.members.every((m) => m.status === "Declined")) projected += d.rate;
    if (d.members.every((m) => m.status === "Confirmed")) {
      confirmed += d.rate;
      due += d.rate - d.paid;
    }
    if (d.members.every(delivered)) complete += d.rate;
  }
  const profit = t.fee - t.repost - (b.expenses ?? t.reserve) - projected;
  return {
    planned,
    confirmed,
    complete,
    paid,
    due,
    seats,
    accepted,
    done,
    declined,
    projected,
    profit,
    margin: (100 * profit) / t.fee,
  };
}
export class RuleError extends Error {}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message);
}
const newMember = (handle: string): Member => ({
  handle,
  status: "Pending",
  quote: "",
  comment: "",
  note: "",
});
export function initialize(s: {
  client: string;
  domain: string;
  category: string;
  tier: { name: string; fee: number; repost: number; min: number; max: number };
  margin: number;
  other: number;
  creatorBudget?: number;
  overrideApproved?: boolean;
  objectives?: string[];
  description?: string;
  deals: { members: { handle: string }[]; shared: boolean; rate: number }[];
}) {
  const ceiling = s.creatorBudget;
  check(
    ceiling === undefined ||
      (Number.isSafeInteger(ceiling) && ceiling >= 0 && ceiling <= maxCreatorBudget),
    "Invalid saved creator budget.",
  );
  const exception = needsOverride(s.tier, s.margin, s.other, ceiling);
  check(!exception || s.overrideApproved === true, "Approve the budget override before execution.");
  const terms: Terms = {
    ...(ceiling === undefined ? {} : { creatorBudget: ceiling }),
    ...(exception ? { overrideApproved: true } : {}),
    originalSpend: s.deals.reduce((sum, d) => sum + d.rate, 0),
    client: s.client,
    domain: s.domain,
    category: s.category,
    target: s.tier.name,
    fee: s.tier.fee,
    repost: s.tier.repost,
    reserve: s.other,
    margin: s.margin,
  };
  const handles = s.deals.flatMap((d) => d.members.map((m) => m.handle));
  check(
    handles.length >= s.tier.min &&
      handles.length <= s.tier.max &&
      new Set(handles).size === handles.length &&
      s.deals.every(
        (d) =>
          d.members.length > 0 &&
          d.shared === d.members.length > 1 &&
          Number.isSafeInteger(d.rate) &&
          d.rate > 0,
      ),
    "Check saved roster size and agreements.",
  );
  const board: Board = {
    expenses: null,
    deals: s.deals.map((d) => ({
      members: d.members.map((m) => newMember(m.handle)),
      rate: d.rate,
      paid: 0,
      termsChecked: false,
    })),
  };
  check(
    totals(terms, board).planned <=
      (ceiling ?? allowance(terms, terms.margin, terms.reserve)),
    "Saved plan exceeds its budget.",
  );
  return { terms, board };
}
function replacementLimit(t: Terms, board: Board) {
  const room = allowance(t, t.margin, board.expenses ?? t.reserve);
  if (t.creatorBudget === undefined) return room;
  // The exception authorizes a fixed shortfall at the saved reserve. Extra
  // expenses consume that room; savings never raise the custom ceiling.
  const shortfall = t.overrideApproved === true
    ? Math.max(0, t.creatorBudget - allowance(t, t.margin, t.reserve))
    : 0;
  return Math.min(t.creatorBudget, room + shortfall);
}
function evidence(link: string, h: string) {
  if (!link) return "";
  const match =
    /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{0,19})\/?(?:\?[^\s#]*)?$/i.exec(
      link,
    );
  check(match && match[1].toLowerCase() === h, `Use an X post URL for @${h}.`);
  return `https://x.com/${h}/status/${match[2]}`;
}
export function change(terms: Terms, prev: Board, c: Command) {
  const board = structuredClone(prev),
    deals = board.deals;
  const lookup = (h: string) => {
    const deal = deals.find((d) => d.members.some((m) => m.handle === h));
    check(deal, "Creator not found. Refresh the campaign.");
    return { deal, person: deal.members.find((m) => m.handle === h)! };
  };
  let summary = "";
  const review = new Set<Agreement>();
  if (c.kind === "expense") {
    summary =
      c.expenses === null
        ? "Restored expense reserve"
        : `Other costs set to $${c.expenses}`;
    board.expenses = c.expenses;
  } else if (c.kind === "status") {
    for (const h of c.handles) {
      const { deal, person } = lookup(h);
      if (c.status === "Confirmed") {
        check(
          deal.termsChecked,
          "Check the agreement terms before confirming.",
        );
        if (person.status !== "Confirmed") review.add(deal);
      } else
        check(
          !person.quote && !person.comment && !deal.paid,
          "Cannot reverse a confirmation with evidence or payment.",
        );
      person.status = c.status;
    }
    summary = `${c.status}: ${c.handles.map((h) => "@" + h).join(", ")}`;
  } else {
    const { deal, person } = lookup(c.handle);
    switch (c.kind) {
      case "proof": {
        const quote = evidence(c.quote, c.handle),
          comment = evidence(c.comment, c.handle);
        check(
          person.status === "Confirmed" || (!quote && !comment),
          "Confirm this creator before verifying a post.",
        );
        person.quote = quote;
        person.comment = comment;
        person.note = c.note;
        const ids = deals
          .flatMap((d) => d.members.flatMap((m) => [m.quote, m.comment]))
          .filter(Boolean)
          .map((x) => x.split("/").pop());
        check(
          ids.length === new Set(ids).size,
          "Each deliverable needs its own distinct post.",
        );
        summary = `@${c.handle}: ${quote ? "quote verified" : "quote pending"}, ${comment ? "comment verified" : "comment pending"} · notes updated`;
        break;
      }
      case "terms":
        check(
          c.checked || !deal.members.some((m) => m.status === "Confirmed"),
          "Resolve confirmations before clearing terms.",
        );
        deal.termsChecked = c.checked;
        if (c.checked) review.add(deal);
        summary = `Agreement @${c.handle}: terms ${c.checked ? "checked" : "reopened"} ($${deal.rate})`;
        break;
      case "payment":
        check(
          deal.termsChecked &&
            deal.members.every((m) => m.status === "Confirmed"),
          "Confirm the entire agreement before recording payment.",
        );
        check(c.paid <= deal.rate, "Paid total exceeds agreement.");
        summary = `Agreement @${c.handle}: paid total $${deal.paid} → $${c.paid}`;
        deal.paid = c.paid;
        break;
      case "replace":
        check(
          deal.members.length === 1 &&
            person.status === "Declined" &&
            !deal.paid,
          "Replace only declined solo selections.",
        );
        check(
          !deals.some((d) => d.members.some((m) => m.handle === c.replacement)),
          "Already on this campaign.",
        );
        summary = `Replaced @${c.handle} ($${deal.rate}) with @${c.replacement} ($${c.rate})`;
        deal.rate = c.rate;
        deal.members = [newMember(c.replacement)];
        deal.termsChecked = false;
        review.add(deal);
        check(
          totals(terms, board).planned <= replacementLimit(terms, board),
          "Replacement exceeds available creator budget.",
        );
        break;
    }
  }
  return { board, summary, review: [...review] };
}
// Resolve campaign wall time independently of the browser timezone. Reject DST gaps and folds.
export function launchInstant(local: string, zone: string) {
  check(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local),
    "Enter a launch date and time.",
  );
  const base = Date.parse(local + ":00Z");
  check(
    Number.isFinite(base) &&
      new Date(base).toISOString().slice(0, 16) === local,
    "Invalid launch date.",
  );
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    throw new RuleError("Choose a valid time zone.");
  }
  const wall = (time: number) => {
    const t = Object.fromEntries(
      fmt.formatToParts(time).map((x) => [x.type, x.value]),
    );
    return Date.parse(
      `${t.year}-${t.month}-${t.day}T${t.hour}:${t.minute}:00Z`,
    );
  };
  const candidates = new Set(
    [base - 86400000, base, base + 86400000]
      .map((t) => base - (wall(t) - t))
      .filter((t) => wall(t) === base),
  );
  check(
    candidates.size === 1,
    "Ambiguous or skipped local time. Enter the equivalent UTC date and choose UTC.",
  );
  return new Date([...candidates][0]);
}
