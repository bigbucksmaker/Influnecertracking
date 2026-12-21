import type { Creator, Deal, Policy } from "@/lib/studio";
import styles from "./ReplacementEvidence.module.css";

export type EvidenceProps = {
  people: Map<
    string,
    Creator & { picture?: string | null; display?: string | null }
  >;
  flags?: Map<string, { prior: boolean; keeps: number; replaces: number }>;
  tags: string[];
  policy: Policy;
};

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function cost(d?: Deal) {
  if (!d) return "No deal";
  return `${money.format(d.rate)}${d.shared || d.members.length > 1 ? ` shared · ${d.members.length} seats` : " · solo"}`;
}

// Only count roster statuses. Titles, clients and free-text notes stay out of the preview.
function usage(handle: string, history: Policy["history"]) {
  if (!history?.length) return "History unavailable";
  let lists = 0,
    posted = 0,
    paid = 0,
    bundled = 0;
  for (const { members } of history) {
    if (!Object.hasOwn(members, handle)) continue;
    const status = members[handle];
    lists++;
    if (status.startsWith("posted")) posted++;
    if (status.startsWith("paid")) paid++;
    if (status.endsWith("Bundle")) bundled++;
  }
  if (!lists) return "No prior lists";
  return `${lists} ${lists === 1 ? "list" : "lists"} · ${posted} marked posted · ${paid} paid only${bundled ? ` · ${bundled} bundled` : ""}`;
}

export default function ReplacementEvidence({
  outgoing,
  incoming,
  people,
  flags,
  tags,
  policy,
}: EvidenceProps & { outgoing: Deal[]; incoming: Deal[] }) {
  const brief = new Set(tags.filter((t) => t !== "Roster"));
  function evidence(handle?: string) {
    if (!handle) return;
    const p = people.get(handle);
    const flag = flags?.get(handle);
    const topics = [...new Set(p?.tags.filter((t) => t !== "Roster"))];
    const matches = topics.filter((t) => brief.has(t));
    // The source can report zero for an empty observation window on thin profiles.
    const measured =
      p &&
      Number.isFinite(p.engagement) &&
      p.engagement >= 0 &&
      (!p.thin || p.engagement > 0);
    return {
      Creator: `@${handle}`,
      "Past use": usage(handle, policy.history),
      "Median engagement": measured
        ? p.engagement.toLocaleString("en-US")
        : "Unavailable",
      "Data confidence": !p
        ? "No profile"
        : p.thin
          ? "Limited data"
          : measured
            ? "Not flagged as limited"
            : "Unknown",
      "Topic overlap": !brief.size
        ? "No brief topics"
        : !topics.length
          ? "No creator topics recorded"
          : matches.join(", ") || "No overlap",
      "Team influence": !flags
        ? "Feedback unavailable"
        : !flag
          ? "No signal recorded"
          : [
              flag.prior && "Previously flagged",
              flag.keeps || flag.replaces
                ? `${flag.keeps} keep · ${flag.replaces} replace`
                : "No votes recorded",
            ]
              .filter(Boolean)
              .join(" · "),
    };
  }
  const count = Math.max(outgoing.length, incoming.length);
  return (
    <div className={styles.review}>
      <p>
        Only changed deals are shown. Shared prices count once.{" "}
        {count > 1 && "Deals are aligned for review, not matched one-to-one."}
      </p>
      {Array.from({ length: count }, (_, i) => {
        const before = outgoing[i],
          after = incoming[i];
        const seats = Math.max(
          before?.members.length ?? 0,
          after?.members.length ?? 0,
        );
        return (
          <table
            key={i}
            className={styles.comparison}
            aria-label={`Changed deals ${i + 1} of ${count}`}
          >
            <thead>
              <tr>
                <th scope="col">Evidence</th>
                <th scope="col">Existing · out</th>
                <th scope="col">Proposed · in</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Deal cost</th>
                <td>{cost(before)}</td>
                <td>{cost(after)}</td>
              </tr>
            </tbody>
            {Array.from({ length: seats }, (_, j) => {
              const left = evidence(before?.members[j]?.handle),
                right = evidence(after?.members[j]?.handle);
              return (
                <tbody key={j}>
                  {(
                    Object.keys(left ?? right ?? {}) as (keyof NonNullable<
                      typeof left
                    >)[]
                  ).map((label) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td>
                        {left?.[label] ??
                          (label === "Creator" ? "No creator" : "—")}
                      </td>
                      <td>
                        {right?.[label] ??
                          (label === "Creator" ? "No creator" : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        );
      })}
      <p>
        Team influence shows prior flags and reviews about influential
        followers, not measured reach. Confidence refers to profile data, not
        predicted results.
      </p>
    </div>
  );
}
