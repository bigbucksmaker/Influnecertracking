"use client";

import { useId } from "react";
import styles from "./BriefControls.module.css";

const goals = ["Fundraising", "Signups", "Demos booked", "Brand awareness"];
const limit = 100_000;
const usd = (n: number) =>
  Number.isFinite(n) ? `$${n.toLocaleString("en-US")}` : "—";

type ObjectiveProps = {
  value: string[];
  onChange: (x: string[]) => void;
  description: string;
  onDescription: (x: string) => void;
  disabled: boolean;
};

export function Objectives({
  value,
  onChange,
  description,
  onDescription,
  disabled,
}: ObjectiveProps) {
  const id = useId();
  return (
    <div className={styles.brief}>
      <div className={styles.line}>
        <span id={id}>Campaign objectives</span>
        <span className={styles.hint}>Select all that apply</span>
      </div>
      <div className={styles.cards} role="group" aria-labelledby={id}>
        {goals.map((goal) => {
          const selected = value.includes(goal);
          return (
            <button
              className={styles.card}
              key={goal}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  selected
                    ? value.filter((item) => item !== goal)
                    : [...value, goal],
                )
              }
            >
              <span aria-hidden="true">{selected ? "✓" : "+"}</span>
              {goal}
            </button>
          );
        })}
      </div>
      <div className={styles.line}>
        <label htmlFor={`${id}-description`}>Product description</label>
        <span className={styles.hint}>{description.length} / 800</span>
      </div>
      <textarea
        id={`${id}-description`}
        rows={3}
        disabled={disabled}
        maxLength={800}
        placeholder="What does the product do, and who is it for?"
        value={description}
        onChange={(e) => onDescription(e.currentTarget.value)}
      />
    </div>
  );
}

type BudgetProps = {
  standard: number;
  value: number | undefined;
  onChange: (x: number | undefined) => void;
  fee: number;
  repost: number;
  other: number;
  margin: number;
  disabled: boolean;
};

export function CreatorBudget({
  standard,
  value,
  onChange,
  fee,
  repost,
  other,
  margin,
  disabled,
}: BudgetProps) {
  const id = useId();
  const custom = value !== undefined;
  const amount = value ?? standard;
  const valid =
    Number.isInteger(amount) && amount >= 0 && (!custom || amount <= limit);
  const above = custom && valid && amount > standard;
  const actual = (100 * (fee - repost - other - amount)) / fee;
  const slider = Number.isFinite(amount)
    ? Math.max(0, Math.min(limit, amount))
    : 0;

  return (
    <div className={styles.budget}>
      <div className={styles.line}>
        <label htmlFor={id}>Creator budget ($)</label>
        <span className={styles.hint}>{custom ? "Custom" : "Standard"}</span>
      </div>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        step={1}
        min={0}
        max={
          custom
            ? limit
            : Math.max(limit, Number.isFinite(standard) ? standard : 0)
        }
        disabled={disabled}
        required
        aria-invalid={!valid}
        aria-describedby={`${id}-details`}
        value={Number.isFinite(amount) ? amount : ""}
        // A cleared field emits NaN immediately. Only Reset means undefined.
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
      <input
        className={styles.slider}
        type="range"
        min={0}
        max={limit}
        step={1}
        value={slider}
        aria-label="Custom creator budget in dollars"
        aria-valuetext={usd(slider)}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
      <div className={`${styles.line} ${styles.hint}`}>
        <span>$0</span>
        <span>{usd(limit)}</span>
      </div>
      <div className={styles.line}>
        <span className={styles.hint}>Standard: {usd(standard)}</span>
        <button
          type="button"
          disabled={disabled || !custom}
          onClick={() => onChange(undefined)}
        >
          Reset to standard
        </button>
      </div>
      <div id={`${id}-details`} aria-live="polite">
        <div className={styles.line}>
          Margin at full spend
          <b>
            {valid && fee > 0 && Number.isFinite(actual)
              ? `${actual.toFixed(1)}%`
              : "—"}
          </b>
        </div>
        {!valid && (
          <div className={styles.warning} role="alert">
            {custom
              ? "Enter whole dollars from $0 to $100,000 or reset to standard."
              : "Check the fee, costs and target margin."}
          </div>
        )}
        {above && (
          <div className={styles.warning} role="alert">
            {usd(amount - standard)} above standard. Full spend puts margin
            below the {margin}% target.
          </div>
        )}
        {!custom && amount > limit && (
          <div className={styles.hint}>
            Standard exceeds the slider limit. Moving it sets a custom budget.
          </div>
        )}
      </div>
    </div>
  );
}
