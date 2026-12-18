"use client";
import { useState } from "react";
import { refine } from "@/lib/roster-refine";
import { keys, total } from "@/lib/roster-scenarios";
import type { Deal, Tier } from "@/lib/studio";
import s from "./Studio.module.css";
const usd = (x: number) =>
  x.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
export default function RefinePicks({
  deals,
  pool,
  locked,
  tier,
  room,
  busy,
  apply,
  undo,
  redo,
}: {
  deals: Deal[];
  pool: Deal[];
  locked: Set<string>;
  tier: Tier;
  room: number;
  busy: boolean;
  apply: (d: Deal[]) => void;
  undo?: () => void;
  redo?: () => void;
}) {
  const [preview, show] = useState<Deal[] | null>(null),
    [notice, say] = useState("");
  function inspect() {
    try {
      const plan = refine(deals, pool, locked, tier, room);
      if (plan === deals) {
        say("Already within budget and package size. All picks kept.");
        show(null);
      } else {
        say("");
        show(plan);
      }
    } catch (e) {
      say(e instanceof Error ? e.message : "Check terms.");
      show(null);
    }
  }
  const base = keys(deals),
    next = keys(preview ?? []),
    drop = base.filter((h) => !next.includes(h)),
    add = next.filter((h) => !base.includes(h));
  return (
    <div className={s.context}>
      <div className={s.line}>
        <button disabled={busy} onClick={inspect}>
          Refine roster
        </button>
        <button disabled={!undo} onClick={undo}>
          Undo
        </button>
        <button disabled={!redo} onClick={redo}>
          Redo
        </button>
      </div>
      <p>
        Keep as many creators as possible at the current count, within package
        limits. Locked deals stay together. Undo covers the last 30 local pick
        and lock edits, not financial terms or saved versions.
      </p>
      {notice && <p role="status">{notice}</p>}
      {preview && (
        <div aria-live="polite">
          <h3>
            {base.length - drop.length} retained · {drop.length} out ·{" "}
            {add.length} in
          </h3>
          <p>
            {usd(total(deals))} → {usd(total(preview))} ·{" "}
            {usd(room - total(preview))} remaining
          </p>
          <p>Remove: {drop.map((h) => "@" + h).join(", ") || "None"}</p>
          <p>Add: {add.map((h) => "@" + h).join(", ") || "None"}</p>
          <div className={s.line}>
            <button disabled={busy} onClick={() => apply(preview)}>
              Apply refinement
            </button>
            <button onClick={() => show(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
