"use client";

import { useState } from "react";
import {
  delivered,
  totals,
  type Agreement,
  type Command,
  type Confirmation,
  type Member,
  type Run,
} from "../lib/execution";
import s from "./ExecutionBoard.module.css";

type Props = { run: Run; send: (command: Command) => Promise<boolean>; busy: boolean };
type Actions = Pick<Props, "busy" | "send">;
const statuses: Confirmation[] = ["Pending", "Contacted", "Confirmed", "Declined"];
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0 });
const money = (n: number) => usd.format(n);
const name = (h: string) => "@" + h.replace(/^@/, "");
const confirmed = (d: Agreement) => d.members.every((m) => m.status === "Confirmed");
const locked = (m: Member, d: Agreement) => Boolean(d.paid || m.quote || m.comment);
const postPattern = "https://(?:www\\.)?(?:x|twitter)\\.com/[a-zA-Z0-9_]+/status/[0-9]+(?:[/?#].*)?";
const isPost = new RegExp("^" + postPattern + "$");

function Amount({ deal, expenses, send, busy }: Actions & { deal?: Agreement; expenses?: number | null }) {
  const [editing, setEditing] = useState(false);
  const handle = deal?.members[0].handle;
  if (!editing)
    return (
      <button type="button" disabled={busy} className={s.link} onClick={() => setEditing(true)}>
        {deal
          ? `Paid ${money(deal.paid)} · Edit`
          : expenses == null
            ? "Enter actual expenses"
            : "Edit expenses"}
      </button>
    );
  return (
    <form
      className={s.form}
      onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(new FormData(e.currentTarget).get("total"));
        if (await send(handle ? { kind: "payment", handle, paid: n } : { kind: "expense", expenses: n }))
          setEditing(false);
      }}
    >
      <label>
        {deal ? "Total paid (USD)" : "Actual expenses (USD)"}
        <input
          name="total"
          type="number"
          required
          min="0"
          step="1"
          max={deal?.rate ?? 10000000}
          defaultValue={deal?.paid ?? expenses ?? ""}
          disabled={busy}
        />
      </label>
      <small>{deal ? "Record only. No money is sent." : "Replaces the reserve, even at $0."}</small>
      <div className={s.line}>
        <button className={s.primary} disabled={busy}>
          Save
        </button>
        <button disabled={busy} type="button" onClick={() => setEditing(false)}>
          Cancel
        </button>
        {!deal && expenses != null && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await send({ kind: "expense", expenses: null })) setEditing(false);
            }}
          >
            Use reserve
          </button>
        )}
      </div>
    </form>
  );
}

function Finances({ run, send, busy }: Props) {
  const { terms: t, board: b } = run;
  const x = totals(t, b);
  const remaining = x.seats - x.accepted - x.declined;
  const partial = b.deals.filter(
    (d) => d.members.some((m) => m.status === "Declined") && !d.members.every((m) => m.status === "Declined"),
  ).length;
  return (
    <section aria-label="Campaign overview" className={s.panel} aria-live="polite">
      <div className={s.stats}>
        <div>
          Confirmed
          <strong>
            {x.accepted} <span>/ {x.seats}</span>
          </strong>
          <progress value={x.accepted} max={x.seats || 1} aria-label="Confirmed creators" />
          <small>
            {remaining} awaiting reply or outreach · {x.declined} declined
          </small>
        </div>
        <div>
          Delivered
          <strong>
            {x.done} <span>/ {x.seats}</span>
          </strong>
          <progress value={x.done} max={x.seats || 1} aria-label="Delivered creators" />
          <small>{x.accepted - x.done} confirmed without both links</small>
        </div>
        <div>
          Amount due<strong>{money(x.due)}</strong>
          <small>
            {money(x.confirmed)} confirmed
            <br />
            {money(x.paid)} paid
          </small>
        </div>
        <div>
          Projected profit<strong className={x.profit < 0 ? s.warn : s.green}>{money(x.profit)}</strong>
          <small>
            {Number.isFinite(x.margin) ? x.margin.toFixed(1) + "%" : "—"} margin · {t.margin}% target
            <br />
            {b.expenses === null ? "Using reserve" : "Using actual expenses"}
            {t.creatorBudget!==undefined&&<><br />{t.overrideApproved?"Approved exception":"Creator limit"}: {money(t.creatorBudget)}</>}
          </small>
        </div>
      </div>
      <div className={s.finance}>
        <div className={s.line}>
          <span>
            Fee <b>{money(t.fee)}</b>
          </span>
          <span>
            Reposts <b>{money(t.repost)}</b>
          </span>
          <span>
            Projected bookings <b>{money(x.projected)}</b>
          </span>
          <span>
            {b.expenses === null ? "Reserve" : "Expenses"} <b>{money(b.expenses ?? t.reserve)}</b>
          </span>
          <Amount expenses={b.expenses} busy={busy} send={send} />
        </div>
        <details>
          <summary>Booking breakdown · {b.deals.length} agreements</summary>
          <div className={s.line}>
            <span>
              Planned <b>{money(x.planned)}</b>
            </span>
            <span>
              Confirmed <b>{money(x.confirmed)}</b>
            </span>
            <span>
              Delivered <b>{money(x.complete)}</b>
            </span>
            <span>
              Original reserve <b>{money(t.reserve)}</b>
            </span>
          </div>
          <small>
            Each agreement counts once. Its full rate stays projected until everyone declines. Confirmed and
            delivered amounts require everyone in the agreement. Due is confirmed spend less payments
            recorded.
          </small>
        </details>
        {partial > 0 && (
          <div className={s.warn}>
            {partial} shared {partial === 1 ? "agreement has" : "agreements have"} mixed responses including a
            decline. Review the terms with the team.
          </div>
        )}
      </div>
    </section>
  );
}

function Editor({
  member: m,
  solo,
  send,
  busy,
  close,
}: Actions & { member: Member; solo: boolean; close: () => void }) {
  const canPost = m.status === "Confirmed";
  return (
    <div className={s.editor}>
      <form
        className={s.form}
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const read = (key: string) => String(data.get(key) ?? "").trim();
          if (
            await send({
              kind: "proof",
              handle: m.handle,
              quote: read("quote"),
              comment: read("comment"),
              note: read("note"),
            })
          )
            close();
        }}
      >
        {canPost ? (
          <>
            <div className={s.fields}>
              {(["quote", "comment"] as const).map((key) => (
                <label key={key}>
                  {key === "quote" ? "Quote" : "Comment"} URL{" "}
                  {isPost.test(m[key]) && (
                    <a href={m[key]} target="_blank" rel="noreferrer">
                      Open saved ↗
                    </a>
                  )}
                  <input
                    type="url"
                    maxLength={500}
                    name={key}
                    pattern={postPattern}
                    title="Enter a full X status URL"
                    placeholder="https://x.com/handle/status/…"
                    defaultValue={m[key]}
                    disabled={busy}
                  />
                </label>
              ))}
            </div>
            <small>
              Save either link or leave both blank. Delivery requires two distinct X posts by {name(m.handle)}
              . Clear a field to remove its link.
            </small>
          </>
        ) : (
          <small>Confirm this creator to record quote and comment URLs.</small>
        )}
        <label>
          Internal notes
          <textarea maxLength={1000} name="note" rows={2} defaultValue={m.note} disabled={busy} />
        </label>
        <div className={s.line}>
          <button className={s.primary} disabled={busy}>
            Save changes
          </button>
          <button type="button" onClick={close} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
      {solo && m.status === "Declined" && (
        <form
          className={s.form}
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (
              await send({
                kind: "replace",
                handle: m.handle,
                replacement: String(data.get("replacement")).trim().replace(/^@/, "").toLowerCase(),
                rate: Number(data.get("rate")),
              })
            )
              close();
          }}
        >
          <b>Replace {name(m.handle)}</b>
          <div className={s.fields}>
            <label>
              New X handle
              <input
                required
                name="replacement"
                pattern="@?[A-Za-z0-9_]{1,15}"
                placeholder="@handle"
                disabled={busy}
              />
            </label>
            <label>
              Directory rate (USD)
              <input required name="rate" type="number" min="1" max="1000000" step="1" disabled={busy} />
            </label>
          </div>
          <small>
            Verify the rate in the directory. Replacement changes this booking, not the saved plan.
          </small>
          <div>
            <button type="submit" disabled={busy}>
              Replace creator
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Creator({
  m,
  d,
  ids,
  selected,
  toggle,
  send,
  busy,
}: Actions & { m: Member; d: Agreement; ids: string[]; selected: boolean; toggle: () => void }) {
  const [edit, setEdit] = useState(false);
  const handle = name(m.handle);
  const solo = d.members.length === 1;
  const evidence = [m.quote, m.comment].filter(Boolean).length;
  return (
    <div className={s.creator}>
      <div className={s.row}>
        <div className={s.identity}>
          <input
            aria-label={`Select ${handle}`}
            type="checkbox"
            checked={selected}
            onChange={toggle}
            disabled={busy}
          />
          <div>
            <b>{handle}</b>
            {m.note && <small className={s.note}>{m.note}</small>}
          </div>
        </div>
        <div>
          <select
            aria-label={`Status for ${handle}`}
            data-state={m.status}
            value={m.status}
            disabled={busy || locked(m, d)}
            onChange={(e) =>
              void send({ kind: "status", handles: [m.handle], status: e.target.value as Confirmation })
            }
          >
            {statuses.map((status) => (
              <option key={status} disabled={status === "Confirmed" && !d.termsChecked}>
                {status}
              </option>
            ))}
          </select>
          {locked(m, d) && <small>Clear {d.paid ? "payment" : "post links"} to change status</small>}
        </div>
        <div>
          {delivered(m) ? (
            <b className={s.green}>✓ Delivered</b>
          ) : m.status === "Confirmed" ? (
            <span>{evidence ? (m.quote ? "Needs comment" : "Needs quote") : "0 / 2 posts"}</span>
          ) : (
            <span>Not confirmed</span>
          )}
          {!!ids.length && (
            <details>
              <summary>{ids.length} detected</summary>
              <small>Review only · not proof</small>
              {ids.map((id, i) => (
                <a key={id} href={`https://x.com/${m.handle}/status/${id}`} target="_blank" rel="noreferrer">
                  Quote {i + 1} ↗{" "}
                </a>
              ))}
            </details>
          )}
        </div>
        <button
          aria-expanded={edit}
          aria-label={`${edit ? "Close" : "Edit"} ${handle}`}
          type="button"
          disabled={busy}
          onClick={() => setEdit(!edit)}
        >
          {edit
            ? "Close"
            : solo && m.status === "Declined"
              ? "Replace"
              : m.status === "Confirmed" && !evidence
                ? "Add links"
                : "Edit"}
        </button>
      </div>
      {edit && <Editor member={m} solo={solo} send={send} busy={busy} close={() => setEdit(false)} />}
    </div>
  );
}

export default function ExecutionBoard({ run, send, busy }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selection, setSelection] = useState<string[]>([]);
  const [status, setStatus] = useState<Confirmation>("Contacted");
  const detected = (m: Member) => {
    const ids = run.detected[m.handle];
    return Array.isArray(ids) ? ids.filter((id) => /^\d+$/.test(id)) : [];
  };
  const filters: Record<string, (m: Member, d: Agreement) => boolean> = {
    All: () => true,
    Pending: (m) => m.status === "Pending",
    Contacted: (m) => m.status === "Contacted",
    Confirmed: (m) => m.status === "Confirmed",
    "Missing links": (m) => m.status === "Confirmed" && !delivered(m),
    Detected: (m) => detected(m).length > 0,
    Delivered: delivered,
    "Payment due": (_, d) => confirmed(d) && d.paid < d.rate,
    Declined: (m) => m.status === "Declined",
  };
  const all = run.board.deals.flatMap((d) => d.members.map((m) => ({ d, m })));
  const search = query.trim().toLowerCase();
  const visible = all.filter(
    ({ m, d }) => filters[filter](m, d) && `${name(m.handle)} ${m.note}`.toLowerCase().includes(search),
  );
  const shown = new Set(visible.map(({ m }) => m.handle));
  const chosen = visible.filter(({ m }) => selection.includes(m.handle));
  const allChosen = !!visible.length && visible.length === chosen.length;
  const block =
    status === "Confirmed" && chosen.some(({ d }) => !d.termsChecked)
      ? "Check booking terms for each selected agreement before confirming."
      : chosen.some(({ d, m }) => locked(m, d) && m.status !== status)
        ? "Deselect locked creators or clear their payments and post links first."
        : "";
  const reset = () => {
    setQuery("");
    setFilter("All");
    setSelection([]);
  };
  return (
    <div className={s.board} aria-busy={busy}>
      <Finances run={run} busy={busy} send={send} />
      <section className={s.panel} aria-label="Creator bookings">
        <div className={s.tools}>
          <div className={s.line}>
            <h2>
              Creator bookings{" "}
              <span>
                {visible.length} / {all.length}
              </span>
            </h2>
            <input
              type="search"
              aria-label="Search handles or notes"
              placeholder="Search handles or notes"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelection([]);
              }}
            />
          </div>
          <div className={s.filters}>
            {Object.entries(filters).map(([key, test]) => (
              <button
                type="button"
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                  setSelection([]);
                }}
              >
                {key} <span>{all.filter(({ m, d }) => test(m, d)).length}</span>
              </button>
            ))}
          </div>
          <div className={s.line}>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={allChosen}
                ref={(el) => {
                  if (el) el.indeterminate = !!chosen.length && !allChosen;
                }}
                disabled={!visible.length || busy}
                onChange={() => setSelection(allChosen ? [] : [...shown])}
              />{" "}
              {chosen.length ? `${chosen.length} selected` : "Select visible"}
            </label>
            {chosen.length ? (
              <>
                <select
                  aria-label="Bulk status"
                  value={status}
                  disabled={busy}
                  onChange={(e) => setStatus(e.target.value as Confirmation)}
                >
                  {statuses.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className={s.primary}
                  disabled={!!block || busy}
                  onClick={async () => {
                    if (await send({ kind: "status", handles: chosen.map(({ m }) => m.handle), status }))
                      setSelection([]);
                  }}
                >
                  Apply status
                </button>
                {block && <span className={s.warn}>{block}</span>}
              </>
            ) : (
              <small>Check booking terms with your team before confirming. Use Edit for notes.</small>
            )}
          </div>
        </div>
        <div className={s.head}>
          <span>Agreement</span>
          <div className={s.row}>
            <span>Creator</span>
            <span>Status</span>
            <span>Delivery</span>
            <span>Details</span>
          </div>
        </div>
        {!visible.length && (
          <div className={s.empty}>
            No matching creators.{" "}
            <button type="button" onClick={reset}>
              Reset filters
            </button>
          </div>
        )}
        {run.board.deals.map((d) => {
          const members = d.members.filter((m) => shown.has(m.handle));
          if (!members.length) return null;
          const handle = d.members[0].handle;
          const shared = d.members.length > 1;
          const hasConfirmed = d.members.some((m) => m.status === "Confirmed");
          return (
            <div key={handle} className={s.deal}>
              <div className={s.terms}>
                <div>
                  <b>{money(d.rate)}</b> {shared && <span>Shared · {d.members.length}</span>}
                </div>
                {shared && members.length !== d.members.length && (
                  <small>{d.members.map((m) => name(m.handle)).join(" + ")}</small>
                )}
                <label className={s.check}>
                  <input
                    type="checkbox"
                    aria-label={`Booking terms checked for ${name(handle)}`}
                    checked={d.termsChecked}
                    disabled={busy || hasConfirmed}
                    onChange={(e) => void send({ kind: "terms", handle, checked: e.target.checked })}
                  />
                  Terms checked
                </label>
                {confirmed(d) ? (
                  <Amount deal={d} send={send} busy={busy} />
                ) : shared && hasConfirmed ? (
                  <small>Payment needs all confirmations</small>
                ) : null}
              </div>
              <div>
                {members.map((m) => (
                  <Creator
                    key={m.handle}
                    m={m}
                    d={d}
                    ids={detected(m)}
                    selected={selection.includes(m.handle)}
                    toggle={() =>
                      setSelection((prev) =>
                        prev.includes(m.handle) ? prev.filter((h) => h !== m.handle) : [...prev, m.handle],
                      )
                    }
                    send={send}
                    busy={busy}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>
      <details className={s.panel}>
        <summary className={s.history}>Recent activity history · {run.history.length}</summary>
        {!run.history.length && <div className={s.empty}>No entries yet.</div>}
        {run.history
          .slice()
          .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
          .map((item, i) => (
            <div key={i} className={s.entry}>
              <time dateTime={item.at}>
                {new Date(item.at).toLocaleString("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: run.zone,
                })}{" "}
                · {run.zone}
              </time>
              <b>{item.actor}</b>
              <span>{item.summary}</span>
            </div>
          ))}
      </details>
    </div>
  );
}
