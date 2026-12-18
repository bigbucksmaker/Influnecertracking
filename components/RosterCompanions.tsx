"use client";
import { useMemo, useState } from "react";
import type { Deal, PriorRoster } from "@/lib/studio";
import { change, pairModel, recommendations } from "@/lib/companions";
import css from "./Studio.module.css";
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
type Props = {
  history: PriorRoster[];
  chosen: Deal[];
  pool: Deal[];
  room: number;
  limit: number;
  fee: number;
  fixed: number;
  busy: boolean;
  onChange: (next: Deal[]) => void;
};
export default function RosterCompanions({
  history,
  chosen,
  pool,
  room,
  limit,
  fee,
  fixed,
  busy,
  onChange,
}: Props) {
  const [removed, remove] = useState("");
  const [filter, filterBy] = useState("");
  const [expanded, expand] = useState(false);
  const [undo, remember] = useState<{
    before: Deal[];
    after: Deal[];
    handle: string;
  } | null>(null);
  const model = useMemo(() => pairModel(history), [history]);
  const suggestions = useMemo(
    () => recommendations(model, pool, chosen),
    [model, pool, chosen],
  );
  const single = chosen.filter((d) => !d.shared && d.members.length === 1);
  const replacing = single.find((d) => d.members[0].handle === removed);
  const active = replacing ? removed : "";
  const base = chosen.reduce((sum, d) => sum + d.rate, 0);
  const seats = chosen.reduce((sum, d) => sum + d.members.length, 0);
  const shown = suggestions
    .map((x) => ({ ...x, links: x.links.filter((l) => l.a !== active) }))
    .filter(
      (x) =>
        x.links.length &&
        x.deal.members[0].handle.includes(
          filter.trim().replace(/^@/, "").toLowerCase(),
        ),
    );
  return (
    <div className={css.context}>
      <h3>Who else did we use?</h3>
      <p>
        These accounts appeared with your picks more often than expected on
        similarly sized lists. They do not change your draft unless you choose
        them.
      </p>
      {undo?.after === chosen && (
        <div className={css.line} role="status">
          Added @{undo.handle}.{" "}
          <button
            disabled={busy}
            onClick={() => {
              onChange(undo.before);
              remember(null);
            }}
          >
            Undo last change
          </button>
        </div>
      )}
      <details>
        <summary>How to read the comparison</summary>
        <p>
          We count only individual entries marked posted or paid, excluding
          bundle labels. For each size band (under 25, 25 to 49, 50 or more),
          multiply the two appearance counts and divide by the number of lists.
          Add these estimates across bands. We show recurring pairs on at least
          four lists across three clients, with a buffer for chance
          coincidences. This measures selection habits, not reach or
          effectiveness.
        </p>
      </details>
      {suggestions.length === 0 ? (
        <p>
          No additional individually priced accounts cleared the evidence
          threshold.
        </p>
      ) : (
        <>
          <div className={css.line}>
            <label>
              Proposed change
              <select value={active} onChange={(e) => remove(e.target.value)}>
                <option value="">Add one creator</option>
                {single.map((d) => (
                  <option key={d.members[0].handle} value={d.members[0].handle}>
                    Replace @{d.members[0].handle} ({money(d.rate)})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Search suggestions
              <input
                type="search"
                placeholder="Creator handle"
                value={filter}
                onChange={(e) => filterBy(e.target.value)}
              />
            </label>
          </div>
          <p>
            {shown.length} options · {money(room - base)} available ·{" "}
            {limit - seats} open slots. Bundles stay intact.
          </p>
          {!shown.length && (
            <p>
              No matches among the remaining pairs. Clear search or choose
              another swap.
            </p>
          )}
          {shown
            .slice(0, expanded ? shown.length : 4)
            .map(({ deal, links }) => {
              const m = deal.members[0],
                best = links[0];
              const next = change(chosen, deal, active, room, limit);
              const delta = deal.rate - (replacing?.rate ?? 0);
              const total = base + delta;
              return (
                <div className={css.companion} key={m.handle}>
                  <div>
                    <strong>@{m.handle}</strong> · {money(deal.rate)}
                    <p>
                      With @{best.a} on <strong>{best.observed} lists</strong>{" "}
                      across {best.clients} clients. Expected{" "}
                      {best.expected.toFixed(1)}.
                    </p>
                    <div aria-hidden="true" className={css.compare}>
                      <div />
                      <div
                        style={{
                          width: `${(100 * best.expected) / best.observed}%`,
                        }}
                      />
                    </div>
                    <details>
                      <summary>
                        See{" "}
                        {links.length === 1
                          ? "the evidence"
                          : `all ${links.length} connections`}
                      </summary>
                      {links.map((l) => (
                        <p key={l.a}>
                          <strong>@{l.a}</strong> · {l.observed} together vs{" "}
                          {l.expected.toFixed(1)} expected.{" "}
                          {l.titles.join(", ")}
                        </p>
                      ))}
                      <p>{m.reason}</p>
                    </details>
                  </div>
                  <div>
                    <strong>
                      {delta > 0 ? "+" : ""}
                      {money(delta)}
                    </strong>{" "}
                    · {(((fee - fixed - total) * 100) / fee).toFixed(1)}% margin
                    <button
                      type="button"
                      disabled={!next || busy}
                      onClick={() => {
                        if (!next) return;
                        remember({
                          before: chosen,
                          after: next,
                          handle: m.handle,
                        });
                        onChange(next);
                        remove("");
                        filterBy("");
                      }}
                    >
                      {next
                        ? (active ? "Swap" : "Add") + " @" + m.handle
                        : total > room
                          ? "Over budget"
                          : "Select a swap"}
                    </button>
                  </div>
                </div>
              );
            })}
          {shown.length > 4 && (
            <button onClick={() => expand(!expanded)}>
              {expanded ? "Show fewer" : `See all ${shown.length}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
