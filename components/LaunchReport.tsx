"use client";
import { useEffect, useState } from "react";
import {
  summary,
  queryFor,
  histories,
  type Review,
  type Appearance,
} from "@/lib/launch-review";
import type { Choice } from "@/lib/command";
import CommandTimeline from "./CommandTimeline";
import s from "./LaunchReport.module.css";
const n = (x?: number | null) =>
  x == null ? "Not recorded" : x.toLocaleString("en-US");
const cash = (x: number) =>
  x.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
const pct = (x: number) => x.toFixed(1) + "%";
const date = (x: number) =>
  new Date(x).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const name = (c: Choice) =>
  c.label + (c.post ? " · …" + c.post.slice(-7) : " · No tracker");
async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch("/api/" + path, { signal, cache: "no-store" });
  if (!r.ok) throw Error();
  return r.json();
}
function useReport(q: string | null) {
  const [state, set] = useState<{ q: string; report?: Review }>();
  useEffect(() => {
    if (q === null) return;
    const c = new AbortController();
    read<Review>("reports?" + q, c.signal)
      .then((report) => {
        if (!c.signal.aborted) set({ q, report });
      })
      .catch(() => {
        if (!c.signal.aborted) set({ q });
      });
    return () => c.abort();
  }, [q]);
  return state?.q === q ? state : null;
}
function metric(label: string, value: string, detail: string) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
      <span>{detail}</span>
    </div>
  );
}
function Financial({ r }: { r: Review }) {
  const { data: d, ledger: l } = r,
    [attest, set] = useState(false),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  if (!l || !d.ops || !d.selected?.campaign)
    return (
      <section>
        {d.opsUnavailable
          ? "Execution unavailable. Reload before reviewing costs."
          : "No execution record linked. Costs and deliveries are unknown."}
      </section>
    );
  const { stats: a, terms: t, expenses } = d.ops,
    id = d.selected.campaign,
    p = summary(d).planned!;
  async function sign() {
    if (!attest || busy || !l) return;
    wait(true);
    fail("");
    try {
      const resp = await fetch("/api/settlement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, revision: l.revision, attest: true }),
      });
      const body = await resp.json();
      if (!resp.ok || !body.ok)
        throw Error(body.error || "Reload before retrying.");
      location.reload();
    } catch (e) {
      wait(false);
      set(false);
      fail(e instanceof Error ? e.message : "Reload and try again.");
    }
  }
  return (
    <>
      <section>
        <div className={s.row}>
          <h2>Financial reconciliation</h2>
          <a href={"/campaigns/execution?id=" + encodeURIComponent(id)}>
            Review execution ↗
          </a>
        </div>
        <p>
          Campaign-wide · USD · Target margin {t.margin}% · Revision{" "}
          {l.revision}
        </p>
        <div className={s.stats}>
          {metric(
            "Original profit",
            cash(p),
            pct((p * 100) / t.fee) + " planned",
          )}
          {metric(
            "Projected profit",
            cash(a.profit),
            pct(a.margin) + " projected",
          )}
          {metric(
            "Reconciled profit",
            l.signed ? cash(a.profit) : "Open",
            l.signed ? pct(a.margin) + " signed" : "Not signed off",
          )}
          {metric("Outstanding", cash(a.due), cash(a.paid) + " paid")}
        </div>
        <div className={s.split}>
          <div>
            <h3>Costs and profit</h3>
            {[
              ["Client fee", t.fee],
              ["Original creator cost", t.originalSpend],
              ["Projected agreements", a.projected],
              ["Repost supplier", t.repost],
              [
                expenses === null
                  ? "Reserve (no actual yet)"
                  : "Direct expenses",
                expenses ?? t.reserve,
              ],
              ["Profit change vs plan", a.profit - p],
            ].map(([k, v]) => (
              <div className={s.line} key={k}>
                {k}
                <b>{cash(Number(v))}</b>
              </div>
            ))}
            <p>
              Payments reduce the balance, not profit. Shared rates count once.
              Unresolved agreements stay in the projection.
            </p>
          </div>
          <div>
            <h3>
              {l.signed ? "Reconciled · " + date(l.signed) : "Before sign-off"}
            </h3>
            {l.issues.length > 0 ? (
              <ul>
                {l.issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : l.signed ? (
              <p>
                Team verification recorded. An execution edit requires fresh
                review.
              </p>
            ) : (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={attest}
                    onChange={(e) => set(e.target.checked)}
                  />{" "}
                  I checked the actual client fee, supplier and other costs,
                  agreement terms, proof and payments against records. All
                  amounts match.
                </label>
                <p>
                  If any amount differs, leave this open. Saving records a team
                  sign-off, not a transfer.
                </p>
                <button
                  className={s.primary}
                  disabled={!attest || busy}
                  onClick={sign}
                >
                  Record financial sign-off
                </button>
                {error && <p role="alert">{error}</p>}
              </>
            )}
          </div>
        </div>
        <details>
          <summary>Agreement ledger · {l.deals.length}</summary>
          {l.deals.map((x) => (
            <div className={s.line} key={x.handles}>
              <span>
                {x.handles} · {x.status}
              </span>
              <b>
                {cash(x.paid)} paid / {cash(x.rate)} rate
              </b>
            </div>
          ))}
        </details>
      </section>
    </>
  );
}
function Compare({ r }: { r: Review }) {
  const d = r.data,
    [q, set] = useState(""),
    peer = useReport(q || null);
  const choices = d.choices.filter(
    (c) =>
      !c.active &&
      c.post &&
      c.key !== d.selected?.key &&
      (!c.campaign || c.campaign !== d.selected?.campaign),
  );
  function values({ data: x, ledger }: Review) {
    const { last, target, progress, multi } = summary(x),
      a = x.ops?.stats;
    return {
      Post: x.post ? "@" + x.post.author : "Unknown",
      Category: x.ops?.terms.category || "Unknown",
      "Campaign package": x.ops?.terms.target || "Unknown",
      "Target progress":
        target && progress !== null
          ? pct(progress)
          : multi
            ? "Multiple posts"
            : "Unknown",
      "Last reading": last ? date(last.at) : "None",
      Views: n(last?.views),
      Engagements: n(last?.engagements),
      "First reading": x.observations.points[0]
        ? date(x.observations.points[0].at)
        : "None",
      "Tracking sessions": n(x.windows.length),
      "Readings / breaks":
        x.observations.points.length + " / " + x.observations.gaps,
      "Quotes found": n(x.observations.events.length),
      "Roster / shared seats": a
        ? a.seats + " / " + x.ops!.members.filter((m) => m.shared).length
        : "Unknown",
      "Delivered / confirmed": a ? a.done + " / " + a.accepted : "Unknown",
      "Projected cost / 1K views":
        a && !multi && last?.views
          ? (
              ((x.ops!.terms.fee - a.profit) * 1000) /
              last.views
            ).toLocaleString("en-US", { style: "currency", currency: "USD" })
          : "Unavailable",
      "Projected cost": a ? cash(x.ops!.terms.fee - a.profit) : "Unknown",
      "Projected margin": a ? pct(a.margin) : "Unknown",
      "Reconciled margin":
        a && ledger?.signed ? pct(a.margin) : "Open or unavailable",
    };
  }
  const left = values(r),
    right = peer?.report ? values(peer.report) : null;
  return (
    <section>
      <h2>Compare launches</h2>
      <p>
        One stopped post per column. Campaign costs and delivery cover the whole
        roster. Observation periods may differ. Cost per 1K uses campaign costs
        and the observed main-post counter, not incremental reach.
      </p>
      {!summary(d).finished ? (
        "Select a stopped launch with readings."
      ) : !choices.length ? (
        "No other stopped posts available."
      ) : (
        <>
          <select
            aria-label="Comparison launch"
            value={q}
            onChange={(e) => set(e.target.value)}
          >
            <option value="">Choose another launch</option>
            {choices.map((c) => (
              <option key={c.key} value={queryFor(c)}>
                {name(c)}
              </option>
            ))}
          </select>
          {q &&
            (!peer
              ? "Loading…"
              : !peer.report
                ? "Comparison unavailable."
                : !summary(peer.report.data).finished
                  ? "No completed observation window."
                  : right && (
                      <div className={s.compare}>
                        <div>
                          <b>Measure</b>
                          <b>Selected</b>
                          <b>Comparison</b>
                        </div>
                        {(Object.keys(left) as (keyof typeof left)[]).map(
                          (k) => (
                            <div key={k}>
                              <span>{k}</span>
                              <b>{left[k]}</b>
                              <b>{right[k]}</b>
                            </div>
                          ),
                        )}
                      </div>
                    ))}
        </>
      )}
    </section>
  );
}
function History() {
  const [rows, update] = useState<Appearance[]>([]),
    [cursor, next] = useState<string | null>(""),
    [q, set] = useState(""),
    [error, fail] = useState(false),
    [busy, wait] = useState(false);
  async function more(before: string, signal?: AbortSignal) {
    wait(true);
    fail(false);
    try {
      const x = await read<{ rows: Appearance[]; before: string | null }>(
        "creator-history" +
          (before ? "?before=" + encodeURIComponent(before) : ""),
        signal,
      );
      if (!signal?.aborted) {
        update((a) => (before ? [...a, ...x.rows] : x.rows));
        next(x.before);
      }
    } catch {
      if (!signal?.aborted) fail(true);
    } finally {
      if (!signal?.aborted) wait(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    void more("", c.signal);
    return () => c.abort();
  }, []);
  const list = histories(rows).filter((x) =>
    x.handle.includes(q.toLowerCase().replace(/^@/, "").trim()),
  );
  return (
    <section>
      <h2>Creator history</h2>
      <p>
        Private execution records only, including simulations. No directory
        prices. Counts cover loaded campaigns; repeat bookings use
        confirmations. Quote metrics require a matching campaign, handle and
        recorded post ID.
      </p>
      <div className={s.row}>
        <input
          type="search"
          placeholder="Find @handle"
          aria-label="Search creators"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <b>
          {new Set(rows.map((x) => x.campaign)).size} campaigns · {list.length}{" "}
          creators
        </b>
        {cursor !== null && (
          <button disabled={busy} onClick={() => more(cursor)}>
            {busy ? "Reading…" : error ? "Retry" : "Load more campaigns"}
          </button>
        )}
      </div>
      {error && <p role="alert">History incomplete. Please retry.</p>}
      {list.map((x) => (
        <details key={x.handle}>
          <summary>
            @{x.handle} · {x.list.length} selected · {x.confirmed} confirmed ·{" "}
            {x.delivered} delivered · {x.declined} declined
          </summary>
          {x.list.map((y) => (
            <article key={y.campaign}>
              <a href={"/reports?campaign=" + encodeURIComponent(y.campaign)}>
                {y.title} ↗
              </a>{" "}
              · {date(y.at)} · {y.category}
              <p>
                {y.source} · {y.status} · Quote{" "}
                {y.quote ? "logged" : "not logged"} · Comment{" "}
                {y.comment ? "logged" : "not logged"}
              </p>
              {cash(y.rate)}{" "}
              {y.shared ? "whole shared agreement, not individual" : "solo"} ·{" "}
              {y.checked ? "terms checked" : "recorded rate only"}
              <p>
                {y.observed
                  ? `Quote: ${n(y.observed.views)} views · ${n(y.observed.engagements)} engagements · ${date(y.observed.at)}`
                  : "No matching quote reading"}
              </p>
              {y.note && <p>Team note: {y.note}</p>}
            </article>
          ))}
        </details>
      ))}
    </section>
  );
}
function Overview({ r }: { r: Review }) {
  const d = r.data,
    o = d.observations,
    { last, progress, target, multi, inside, finished } = summary(d),
    a = d.ops?.stats;
  return (
    <>
      <section>
        <div className={s.row}>
          <h2>Post performance</h2>
          <b>
            {o.live
              ? "Live · provisional"
              : finished
                ? "Tracking stopped"
                : "Incomplete coverage"}
          </b>
        </div>
        <div className={s.stats}>
          {metric(
            "Observed views",
            n(last?.views),
            last ? date(last.at) : "No reading",
          )}
          {metric(
            "Target progress",
            progress === null ? "Unavailable" : pct(progress),
            multi
              ? "Multiple campaign posts"
              : target
                ? n(target) + " guaranteed"
                : "No numeric target",
          )}
          {metric("Engagements", n(last?.engagements), "Includes bookmarks")}
          {metric(
            "Quotes found",
            d.windows.length ? n(o.events.length) : "Unknown",
            d.windows.length
              ? `${inside.length} inside sessions`
              : "No tracker",
          )}
        </div>
        {last && (
          <>
            <h3>Launch timeline</h3>
            <p>
              {o.points.length} readings · {d.windows.length}{" "}
              {d.windows.length === 1 ? "session" : "sessions"} · {o.gaps}{" "}
              {o.gaps === 1 ? "break" : "breaks"} · {o.skipped} suspect readings
              excluded · {o.events.length - inside.length} quotes outside
              sessions
            </p>
            <CommandTimeline
              points={o.points}
              events={inside}
              zone="UTC"
              start={Math.min(...d.windows.map((w) => w.start))}
              end={Math.max(...d.windows.map((w) => w.end))}
            />
            <p>
              Observed counters only. Quote timing does not establish impact.
              Supplier timing and organic share are unknown.
            </p>
          </>
        )}
        {!last && (
          <p>No eligible reading. Missing tracking is not zero delivery.</p>
        )}
      </section>
      {d.ops && a && (
        <section>
          <h2>Campaign delivery</h2>
          <div className={s.stats}>
            {metric(
              "Both links logged",
              `${a.done} / ${a.seats}`,
              "All selected seats",
            )}
            {metric(
              "Confirmed",
              n(a.accepted),
              `${a.accepted - a.done} incomplete`,
            )}
            {metric(
              "Awaiting decision",
              n(a.seats - a.accepted - a.declined),
              `${a.declined} declined`,
            )}
            {metric(
              "Recorded quote matches",
              n(
                new Set(o.events.filter((e) => e.verified).map((e) => e.handle))
                  .size,
              ),
              "This post only",
            )}
          </div>
          <details>
            <summary>Review incomplete commitments</summary>
            {d.ops.members
              .filter(
                (m) => m.status === "Confirmed" && (!m.quote || !m.comment),
              )
              .map((m) => (
                <p key={m.handle}>
                  @{m.handle} · Missing{" "}
                  {[!m.quote && "quote", !m.comment && "comment"]
                    .filter(Boolean)
                    .join(" and ")}
                </p>
              ))}
            {a.accepted === a.done && <p>No incomplete confirmations.</p>}
          </details>
        </section>
      )}
      <Financial r={r} />
    </>
  );
}
export default function LaunchReport({ query }: { query: string }) {
  const state = useReport(query),
    [tab, select] = useState("Overview"),
    r = state?.report,
    d = r?.data,
    c = d?.selected;
  if (!state) return <p role="status">Reading launch records…</p>;
  if (!r || !d || !c)
    return (
      <p role="alert">
        No report available. <a href="/command">Choose a launch</a>
      </p>
    );
  const path = queryFor(c);
  return (
    <div className={s.root}>
      <div className={s.row}>
        <a href={"/command?" + path}>‹ Command centre</a>
        <b>Private · {date(d.now)}</b>
      </div>
      <div className={s.head}>
        <div>
          <small>Launch report</small>
          <h1>{c.label}</h1>
          <p>
            {d.post
              ? "@" + d.post.author + " · Published " + date(d.post.published)
              : "No linked launch post"}
            {d.ops ? " · " + d.ops.terms.category : ""}
          </p>
        </div>
        <select
          aria-label="Launch"
          value={path}
          onChange={(e) => location.assign("/reports?" + e.target.value)}
        >
          {d.choices.map((x) => (
            <option key={x.key} value={queryFor(x)}>
              {name(x)}
            </option>
          ))}
        </select>
      </div>
      <div className={s.tabs}>
        {["Overview", "Compare", "Creators", "Client report"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Overview" ? (
        <Overview r={r} />
      ) : tab === "Compare" ? (
        <Compare r={r} />
      ) : tab === "Creators" ? (
        <History />
      ) : (
        <section>
          <h2>Client report</h2>
          <p>
            Standalone HTML for review and printing to PDF. Includes public post
            identity, observed counters, coverage and aggregate delivery where
            available. Excludes pricing, creator lists, team notes and sign-off
            records.
          </p>
          {summary(d).finished && !d.opsUnavailable ? (
            <a
              className={s.primary}
              href={"/api/client-report?" + path}
              download
            >
              Download client report ↓
            </a>
          ) : (
            "Available after tracking stops with eligible readings and no execution read error."
          )}
          <p>
            Review the file before forwarding it. Nothing is published or sent.
          </p>
        </section>
      )}
    </div>
  );
}
