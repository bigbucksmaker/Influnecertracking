export const objectives = [
  "Fundraising",
  "Signups",
  "Demos booked",
  "Brand awareness",
] as const;

export const maxCreatorBudget = 100_000;
type Price = { fee: number; repost: number };

// Keep negative room: even a zero ceiling may miss the requested margin.
export function allowance(t: Price, margin: number, other: number): number {
  return Math.floor((t.fee * (100 - margin)) / 100) - t.repost - other;
}

export function needsOverride(
  t: Price,
  margin: number,
  other: number,
  creatorBudget?: number,
): boolean {
  return creatorBudget !== undefined && creatorBudget > allowance(t, margin, other);
}
