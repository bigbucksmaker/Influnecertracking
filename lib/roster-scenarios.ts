import type { Deal, Snapshot, Tier } from "./studio";
export const methods = ["Proven", "Balanced", "Audience fit"] as const;
export type Method = (typeof methods)[number];
export interface Revision extends Snapshot {
  method?: Method;
  tags?: string[];
  locked?: string[];
  objectives?: string[];
  description?: string;
  creatorBudget?: number;
  overrideApproved?: boolean;
  historyOn?: boolean;
  parentId?: string;
}
export const keys = (deals: Deal[]) =>
  deals.flatMap((d) => d.members.map((m) => m.handle));
export const total = (deals: Deal[]) => deals.reduce((n, d) => n + d.rate, 0);
const signature = (d: Deal) => [...keys([d])].sort().join(",");
export function retains(old: Deal[], next: Deal[], locked: Set<string>) {
  return old.every(
    (d) =>
      !keys([d]).some((h) => locked.has(h)) ||
      next.some((x) => x.rate === d.rate && signature(x) === signature(d)),
  );
}
export function scenario(
  pool: Deal[],
  current: Deal[],
  locked: Set<string>,
  tier: Tier,
  room: number,
  method: Method,
  hits: Map<string, number>,
  allocate: (deals: Deal[], tier: Tier, room: number) => Deal[],
) {
  if (!Number.isFinite(room) || room < 0)
    throw Error("Check the available budget.");
  const weight = method === "Proven" ? 0 : method === "Balanced" ? 7 : 20;
  const choices = pool.map((d) => ({
    ...d,
    members: d.members.map((m) => {
      const n = Math.min(3, hits.get(m.handle) ?? 0);
      return weight && n
        ? {
            ...m,
            score: m.score + weight * n,
            reason:
              `${method}: ${n} relevant topic${n === 1 ? "" : "s"} / ${m.reason}`.slice(
                0,
                300,
              ),
          }
        : m;
    }),
  }));
  const reserved = choices.filter((d) => keys([d]).some((h) => locked.has(h)));
  if (
    !retains(current, reserved, locked) ||
    keys(reserved).length !== locked.size
  )
    throw Error(
      "A locked agreement or rate changed. Review locks before rebuilding.",
    );
  const seats = tier.aim - locked.size,
    left = room - total(reserved);
  if (seats < 0 || left < 0)
    throw Error(
      "Locked picks exceed the target count or budget. Adjust terms or unlock a deal.",
    );
  const deals = [
    ...reserved,
    ...(seats
      ? allocate(
          choices.filter((d) => !reserved.includes(d)),
          { ...tier, aim: seats },
          left,
        )
      : []),
  ];
  const handles = keys(deals);
  if (
    new Set(handles).size !== handles.length ||
    total(deals) > room ||
    handles.length > tier.max
  )
    throw Error("Check the proposed agreements and terms.");
  return { deals, pool: choices, method };
}
