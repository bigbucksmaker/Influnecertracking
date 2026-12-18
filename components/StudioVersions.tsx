"use client";
import { useState } from "react";
import { keys, total, type Revision } from "@/lib/roster-scenarios";
import styles from "./Studio.module.css";
type Version = {
  id: string;
  author: string;
  createdAt: string;
  snapshot: Revision;
};
const label = (s: Revision) => `${s.client} · ${s.tier.name} · ${s.domain}`;
const usd = (x: number) => `$${x.toLocaleString("en-US")}`;
export default function StudioVersions({
  plans,
  current,
  load,
  more,
  busy,
}: {
  plans: Version[];
  current: Revision | null;
  load: (p: Version) => void;
  more: () => void;
  busy: boolean;
}) {
  const [filter, search] = useState(""),
    [picked, pick] = useState(""),
    [against, compare] = useState("");
  const rows = plans.filter((p) =>
    label(p.snapshot).toLowerCase().includes(filter.toLowerCase()),
  );
  const a = rows.find((p) => p.id === picked) ?? rows[0];
  const s = a?.snapshot;
  const matches = plans.filter(
    (p) =>
      p.id !== a?.id &&
      s &&
      p.snapshot.client.trim().toLowerCase() ===
        s.client.trim().toLowerCase() &&
      p.snapshot.domain.toLowerCase() === s.domain.toLowerCase(),
  );
  const other =
    matches.find((p) => p.id === against) ??
    matches.find((p) => p.id === s?.parentId) ??
    matches[0];
  const b =
    against === "current" && current ? current : (other?.snapshot ?? current);
  const title = (v: Version) =>
    `${label(v.snapshot)} · ${v.createdAt.slice(0, 16).replace("T", " ")} UTC · ${v.id.slice(-5)}`;
  const ids = s ? keys(s.deals) : [],
    base = b ? keys(b.deals) : [];
  return (
    <section>
      <h2>Saved versions</h2>
      <p>
        Every save creates a separate snapshot. Open a copy to edit without
        changing the original. Prices in a snapshot can be older than today’s
        directory.
      </p>
      <div className={styles.line}>
        <label>
          Find client or domain
          <input
            type="search"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label>
          Saved version
          <select
            value={a?.id ?? ""}
            onChange={(e) => {
              pick(e.target.value);
              compare("");
            }}
          >
            {rows.map((v) => (
              <option key={v.id} value={v.id}>
                {title(v)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {s && a ? (
        <>
          <h3>
            {s.client} · {s.method ?? "Original"} · {ids.length} creators ·{" "}
            {usd(total(s.deals))}
          </h3>
          <p>
            Saved by {a.author} · {s.margin}% target · {s.locked?.length ?? 0}{" "}
            locked{s.parentId ? ` · Based on …${s.parentId.slice(-5)}` : ""}
          </p>
          {(current || other) && (
            <label>
              Compare selected version against
              <select
                value={
                  against === "current" && current
                    ? "current"
                    : (other?.id ?? "current")
                }
                onChange={(e) => compare(e.target.value)}
              >
                {current && (
                  <option value="current">
                    Current draft · {current.client}
                  </option>
                )}
                {matches.map((v) => (
                  <option key={v.id} value={v.id}>
                    {title(v)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {b && (
            <div className={styles.context}>
              <strong>
                {ids.filter((h) => base.includes(h)).length} retained ·{" "}
                {usd(total(s.deals) - total(b.deals))} change in spend
              </strong>
              {[
                ["Added", ids.filter((h) => !base.includes(h))],
                ["Removed", base.filter((h) => !ids.includes(h))],
              ].map(([name, handles]) => (
                <p key={String(name)}>
                  {name}:{" "}
                  {(handles as string[]).map((h) => "@" + h).join(", ") ||
                    "None"}
                </p>
              ))}
            </div>
          )}
          <details>
            <summary>View saved agreements</summary>
            {s.deals.map((d) => (
              <p key={d.members[0].handle}>
                {keys([d])
                  .map((h) => "@" + h)
                  .join(" + ")}{" "}
                · {usd(d.rate)}
              </p>
            ))}
          </details>
          <button disabled={busy} onClick={() => load(a)}>
            Open editable copy
          </button>
        </>
      ) : (
        <p>No matching versions loaded.</p>
      )}
      {plans.length >= 10 && (
        <button disabled={busy} onClick={more}>
          Load older versions
        </button>
      )}
    </section>
  );
}
