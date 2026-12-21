"use client";
import { useState } from "react";
import { keys, total, type Revision } from "@/lib/roster-scenarios";
import { budget, type Deal } from "@/lib/studio";
import styles from "./StudioVersions.module.css";
type Version = {
  id: string;
  author: string;
  createdAt: string;
  snapshot: Revision;
};
const label = (s: Revision) => `${s.client} · ${s.tier.name} · ${s.domain}`;
const usd = (x: number) => x.toLocaleString("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 0,
});
const signed = (x: number, format = usd) =>
  `${x > 0 ? "+" : x < 0 ? "−" : ""}${format(Math.abs(x))}`;
const points = (n: number) => `${n.toFixed(1)} pp`;
const groups = ["Rate or agreement changed", "Removed", "Added", "Retained · unchanged"];

function indexDeals(revision?: Revision | null) {
  const byHandle = new Map<string, Deal>();
  for (const deal of revision?.deals ?? []) {
    for (const member of deal.members) byHandle.set(member.handle, deal);
  }
  return byHandle;
}
function sameTerms(left: Deal, right: Deal) {
  return left.shared === right.shared &&
    keys([left]).sort().join(",") === keys([right]).sort().join(",");
}
function finances(v: Revision) {
  const spend = total(v.deals);
  const room = v.creatorBudget ?? budget(v.tier, v.margin, v.other);
  const profit = v.tier.fee - v.tier.repost - v.other - spend;
  const margin = v.tier.fee > 0 ? profit * 100 / v.tier.fee : null;
  return { spend, room, remaining: room - spend, profit, margin };
}
function Overview({ v, saved }: { v: Revision; saved?: Version }) {
  const { spend, room, remaining, profit, margin } = finances(v);
  return (
    <div className={styles.card}>
      <b>{label(v)}</b>{v.objectives?.length?<p>{v.objectives.join(" · ")}</p>:null}{v.overrideApproved&&<p>Above-standard budget approved for this version</p>}
      <div className={styles.meta}>
        {saved ? `Saved by ${saved.author} · ${saved.createdAt.slice(0, 16).replace("T", " ")} UTC · …${saved.id.slice(-5)}` : "Current draft"}
        {v.parentId && ` · Based on …${v.parentId.slice(-5)}`}
        <br />{v.method ?? "Original"} · {v.locked?.length ?? 0} locked
      </div>
      <div className={styles.amount}>{usd(spend)}</div>
      Creator spend · {keys(v.deals).length} creators · {v.deals.length} agreements
      <div className={styles.track} aria-hidden="true">
        <div style={{ width: `${room > 0 ? Math.min(100, 100 * spend / room) : spend ? 100 : 0}%` }} />
      </div>
      <dl>
        <div><dt>Creator budget</dt><dd>{usd(room)}</dd></div>
        <div className={remaining < 0 ? styles.over : undefined}>
          <dt>{remaining < 0 ? "Over budget" : "Remaining"}</dt><dd>{usd(Math.abs(remaining))}</dd>
        </div>
        <div><dt>Gross profit</dt><dd>{usd(profit)}</dd></div>
        <div><dt>Margin</dt><dd>{margin === null ? "—" : `${margin.toFixed(1)}%`}</dd></div>
        <div><dt>Target margin</dt><dd>{v.margin}%</dd></div>
      </dl>
    </div>
  );
}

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
  const [query, setQuery] = useState("");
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
  const baseline = against === "current" && current ? undefined : other;
  const left = indexDeals(b), right = indexDeals(s);
  const handles = Array.from(new Set([...left.keys(), ...right.keys()])).sort();
  const buckets: string[][] = groups.map(() => []);
  for (const handle of handles) {
    const old = left.get(handle), next = right.get(handle);
    const group = !old ? 2 : !next ? 1 :
      old.rate !== next.rate || !sameTerms(old, next) ? 0 : 3;
    buckets[group].push(handle);
  }
  const needle = query.trim().replace(/^@/, "").toLowerCase();
  const visible = buckets.map(list => list.filter(h => h.toLowerCase().includes(needle)));
  const count = visible.flat().length;
  const before = b && finances(b), after = s && finances(s);
  // The first visible member carries the agreement total, even after filtering.
  const anchors = (index: Map<string, Deal>) => {
    const owners = new Map<Deal, string>();
    for (const handle of visible.flat()) {
      const deal = index.get(handle);
      if (deal && !owners.has(deal)) owners.set(deal, handle);
    }
    return owners;
  };
  const owners = [anchors(left), anchors(right)];
  function cell(handle: string, side: 0 | 1) {
    const deal = (side ? right : left).get(handle);
    if (!deal) return <div className={styles.absent}>Not on roster</div>;
    const owner = owners[side].get(deal);
    const partners = keys([deal]).filter(h => h !== handle);
    const old = left.get(handle);
    const changed = side && old && sameTerms(old, deal) ? deal.rate - old.rate : 0;
    return (
      <div className={styles.cell}>
        <div>
          <b>@{handle}</b>
          {(side ? s : b)?.locked?.includes(handle) && <small>Locked</small>}
          {partners.length > 0 && <small>Bundle with @{partners.join(" + @")}</small>}
          {deal.shared && !partners.length && <small>Shared agreement</small>}
        </div>
        {owner === handle ? (
          <div className={styles.price}>
            {usd(deal.rate)}
            {partners.length > 0 && <small>Bundle total</small>}
            {changed !== 0 && <small>{signed(changed)}</small>}
          </div>
        ) : <small>Included with @{owner}</small>}
      </div>
    );
  }
  return (
    <section className={styles.versions}>
      <div className={styles.toolbar}>
        <h2>Saved versions</h2>
        {a&&<a className={styles.open} href={'/campaigns/execution?plan='+encodeURIComponent(a.id)} target="_blank" rel="noreferrer">Start or open campaign ↗</a>}
        {a && <button type="button" className={styles.open} disabled={busy} onClick={() => load(a)}>Open editable copy</button>}
      </div>
      <p>Open a copy of the selected version without changing the original. Saved prices may differ from today’s directory.</p>
      <label>
        Find client or domain
        <input type="search" value={filter} onChange={e => {
          search(e.target.value); compare(""); setQuery("");
        }} />
      </label>
      {s && a && after ? (
        <>
          <div className={b ? styles.pair : undefined}>
            {b && (
              <label>
                From · Compare selected version against
                <select value={baseline?.id ?? "current"} onChange={e => {
                  compare(e.target.value); setQuery("");
                }}>
                  {current && <option value="current">Current draft · {current.client}</option>}
                  {matches.map(v => <option key={v.id} value={v.id}>{title(v)}</option>)}
                </select>
              </label>
            )}
            <label>
              {b && "To · "}Saved version
              <select value={a.id} onChange={e => {
                pick(e.target.value); compare(""); setQuery("");
              }}>
                {rows.map(v => <option key={v.id} value={v.id}>{title(v)}</option>)}
              </select>
            </label>
          </div>
          <div className={b ? styles.pair : undefined}>
            {b && <Overview v={b} saved={baseline} />}
            <Overview v={s} saved={a} />
          </div>
          {before && b && (
            <div className={styles.delta}>
              <b>From → To</b>
              <span>Spend {signed(after.spend - before.spend)}</span>
              <span>Budget {signed(after.room - before.room)}</span>
              {after.margin !== null && before.margin !== null && (
                <span>Margin {signed(Number((after.margin - before.margin).toFixed(1)), points)}</span>
              )}
              <span>Target {signed(s.margin - b.margin, points)}</span>
            </div>
          )}
          <div className={styles.toolbar}>
            <div>
              <h3>{b ? "Roster comparison" : "Saved roster"}</h3>
              {b && <div>{buckets[3].length + buckets[0].length} retained ({buckets[0].length} changed) · {buckets[1].length} removed · {buckets[2].length} added</div>}
            </div>
            <label>Find a creator
              <input type="search" placeholder="@handle" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
          </div>
          <p>Each bundle is priced once per roster. Search filters rows, not totals.</p>
          {needle && <p aria-live="polite">{count} of {handles.length} creators shown</p>}
          {count > 0 ? (
            <div className={styles.board}>
              {b && <div className={`${styles.pair} ${styles.columns}`}>
                <span>From · {baseline ? `…${baseline.id.slice(-5)}` : "Draft"}</span>
                <span>To · …{a.id.slice(-5)}</span>
              </div>}
              {visible.map((list, i) => list.length > 0 && (
                <div key={groups[i]}>
                  <h4 className={styles.group} data-kind={i}>{b ? groups[i] : "Creators"} · {list.length}</h4>
                  {list.map(handle => (
                    <div key={handle} className={`${styles.entry} ${b ? styles.pair : ""}`}>
                      {b && cell(handle, 0)}
                      {cell(handle, 1)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : <p>{needle ? "No matching creators." : "No creators on the roster."}</p>}
          <details>
            <summary>View saved agreements</summary>
            {s.deals.map(d => <p key={d.members[0].handle}>
              @{keys([d]).join(" + @")} · {usd(d.rate)}
            </p>)}
          </details>
        </>
      ) : <p>No matching versions loaded.</p>}
      {plans.length >= 10 && <button type="button" disabled={busy} onClick={more}>Load older versions</button>}
    </section>
  );
}
