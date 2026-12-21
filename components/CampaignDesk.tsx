"use client";
import { useState, useEffect } from "react";
import ExecutionBoard from "./ExecutionBoard";
import {
  launchInstant,
  totals,
  type Run,
  type Terms,
  type Board,
  type Command,
} from "@/lib/execution";
import s from "./CampaignDesk.module.css";
type Item = {
  campaignId: string;
  planId: string;
  zone: string;
  campaign: { name: string; client: string; startDate: string };
};
type Data = {
  run?: Run;
  terms?: Terms;
  board?: Board;
  existing?: string;
  items?: Item[];
};
const view = (id: string) =>
  "/campaigns/execution?id=" + encodeURIComponent(id);
const date = (stamp: string, zone: string) =>
  new Date(stamp).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }) +
  " · " +
  zone;
const usd = (v: number) => "$" + v.toLocaleString("en-US");
const msg = (e: unknown) => (e instanceof Error ? e.message : "Please reload.");
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch("/api/execution" + path, {
    cache: "no-store",
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = await r.json();
  if (!r.ok) throw Error(out.error || "Request failed.");
  return out;
}
export default function CampaignDesk({ query }: { query: string }) {
  const [data, set] = useState<Data>({}),
    [error, show] = useState(""),
    [busy, wait] = useState(true),
    [local, time] = useState(""),
    [zone, tz] = useState("Asia/Dubai"),
    [filter, find] = useState("");
  useEffect(() => {
    let current = true;
    api(query)
      .then((d) => {
        if (current) set(d);
      })
      .catch((e) => {
        if (current) show(msg(e));
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [query]);
  const { terms, board, existing, items, run } = data;
  const metrics = terms && board ? totals(terms, board) : null;
  let instant = "",
    invalid = "";
  if (local) {
    try {
      instant = launchInstant(local, zone).toISOString();
    } catch (e) {
      invalid = msg(e);
    }
  }
  async function send(command: Command) {
    if (!run || busy) return false;
    wait(true);
    show("");
    let saved = false;
    try {
      await api("", "PATCH", { id: run.id, revision: run.revision, command });
      saved = true;
      set(await api(query));
      return true;
    } catch (e) {
      show(saved ? "Edit saved. Reload to see the new revision." : msg(e));
      return false;
    } finally {
      wait(false);
    }
  }
  const results = items?.filter((x) =>
    `${x.campaign.name} ${x.campaign.client}`
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <div className={s.desk}>
      <nav className={s.nav}>
        <a href="/campaigns">Campaigns</a> /{" "}
        <a href="/campaigns/execution">Execution</a>{" "}
        <a href="/studio">Campaign Studio ↗</a>
      </nav>
      {error && (
        <div role="alert" className={s.error}>
          {error} <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
      {busy && (
        <p role="status">{run ? "Updating campaign…" : "Loading execution…"}</p>
      )}
      {items && (
        <>
          <h1>Campaign execution</h1>
          <p>
            Open a campaign to track agreements, confirmations and delivery.
            Start a new one from a saved version in{" "}
            <a href="/studio">Studio → Versions</a>.
          </p>
          <label className={s.field}>
            Search campaigns
            <input
              type="search"
              value={filter}
              onChange={(e) => find(e.target.value)}
              placeholder="Campaign or client"
            />
          </label>
          {results?.map((i) => (
            <a className={s.row} href={view(i.campaignId)} key={i.campaignId}>
              <div>
                <b>{i.campaign.name}</b>
                <p>
                  {i.campaign.client} · Version …{i.planId.slice(-5)}
                </p>
              </div>
              <span>{date(i.campaign.startDate, i.zone)} →</span>
            </a>
          ))}
          {!results?.length && (
            <p>
              {filter
                ? "No matching campaigns."
                : "No campaigns created from Studio yet."}
            </p>
          )}
        </>
      )}
      {terms && metrics && board && (
        <>
          <h1>
            {terms.client} · {terms.target}
          </h1>
          <p>
            {terms.domain} · {terms.category} · Source version …
            {query.slice(-5)}
          </p>
          {existing ? (
            <a className={s.row} href={view(existing)}>
              This version already has a campaign. Open execution →
            </a>
          ) : (
            <form
              className={s.create}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!instant || busy) return;
                const name = new FormData(e.currentTarget).get("name");
                wait(true);
                show("");
                try {
                  const out = await api("", "POST", {
                    planId: new URLSearchParams(query).get("plan"),
                    name,
                    local,
                    zone,
                    approved: true,
                  });
                  location.assign(view(out.id));
                } catch (e) {
                  show(msg(e));
                  wait(false);
                }
              }}
            >
              <h2>Start from this saved roster</h2>
              <p>
                {metrics.seats} creators · {board.deals.length} agreements ·{" "}
                {usd(metrics.planned)} planned · {metrics.margin.toFixed(1)}%
                projected margin
                {terms.creatorBudget!==undefined&&<><br/>{terms.overrideApproved?"Above-standard budget approved":"Custom creator budget"}: {usd(terms.creatorBudget)}</>}
              </p>
              <p>
                Fee {usd(terms.fee)} · Reposts {usd(terms.repost)} · Reserve{" "}
                {usd(terms.reserve)}
              </p>
              <details>
                <summary>Review creators and agreement prices</summary>
                {board.deals.map((d) => (
                  <p key={d.members[0].handle}>
                    {d.members.map((m) => "@" + m.handle).join(" + ")} ·{" "}
                    {usd(d.rate)}
                  </p>
                ))}
              </details>
              <label className={s.field}>
                Campaign name
                <input
                  required
                  name="name"
                  maxLength={120}
                  defaultValue={`${terms.client} · ${terms.target}`.slice(
                    0,
                    120,
                  )}
                />
              </label>
              <div className={s.grid}>
                <label className={s.field}>
                  Launch date and time
                  <input
                    type="datetime-local"
                    required
                    value={local}
                    onChange={(e) => time(e.target.value)}
                  />
                </label>
                <label className={s.field}>
                  Time zone
                  <input
                    required
                    list="timezones"
                    value={zone}
                    onChange={(e) => tz(e.target.value)}
                  />
                  <datalist id="timezones">
                    {[
                      "Asia/Dubai",
                      "UTC",
                      "America/New_York",
                      "America/Los_Angeles",
                      "Europe/London",
                      "Asia/Kolkata",
                      "Asia/Singapore",
                    ].map((x) => (
                      <option key={x} value={x} />
                    ))}
                  </datalist>
                </label>
              </div>
              <p aria-live="polite">
                {invalid ||
                  (instant
                    ? date(instant, "UTC")
                    : "Use an IANA time zone such as Asia/Dubai.")}
              </p>
              <label>
                <input type="checkbox" required /> I approve this version for
                execution. Prices are copied, not confirmed. No outreach or
                payments will be sent.
              </label>
              <button className={s.primary} disabled={!instant || busy}>
                Create campaign →
              </button>
            </form>
          )}
        </>
      )}
      {run && (
        <>
          <h1>{run.name}</h1>
          <p>
            {run.terms.client} · {run.terms.target} ·{" "}
            {date(run.launch, run.zone)} · Version …{run.planId.slice(-5)} ·
            Original plan {usd(run.terms.originalSpend)}
          </p>
          <div className={s.nav}>
            <a href={"/campaigns/" + encodeURIComponent(run.id)}>
              Campaign analytics ↗
            </a>
            <a href={"/command?campaign="+encodeURIComponent(run.id)}>Launch command centre ↗</a>
            <a href={"/reports?campaign="+encodeURIComponent(run.id)}>Launch report ↗</a>
            <button disabled={busy} onClick={() => location.reload()}>
              Refresh activity
            </button>
          </div>
          <ExecutionBoard run={run} busy={busy} send={send} />
        </>
      )}
    </div>
  );
}
