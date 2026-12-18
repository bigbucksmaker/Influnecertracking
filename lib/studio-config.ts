import { z } from "zod";
import { prisma } from "@/lib/db";
const amount = z.number().int().min(0).max(10000000);
const seats = z.number().int().min(1).max(200);
const handle = z
  .string()
  .regex(/^[a-z0-9_]{1,15}$/)
  .refine((h) => !["constructor", "prototype", "__proto__"].includes(h));
const label = z.string().trim().min(1).max(20);
export const tier = z
  .object({
    name: label,
    fee: amount.positive(),
    repost: amount,
    min: seats,
    max: seats,
    aim: seats,
    high: amount.optional(),
  })
  .refine((t) => t.min <= t.aim && t.aim <= t.max);
const pct = z.number().int().min(0).max(100);
export const schema = z
  .object({
    booking: z
      .record(
        handle,
        z.union([
          z.enum(["bundle", "confirm", "review", "unavailable"]),
          amount.positive().max(1000000),
        ]),
      )
      .optional(),
    requireApproval: z.boolean().optional(),
    history: z
      .array(
        z
          .object({
            date: z.string().date().optional(),
            title: z.string().trim().min(1).max(90),
            client: z.string().trim().min(1).max(80),
            category: z.enum(["Hardware", "Frontier AI", "Software", "Other"]),
            members: z
              .record(
                handle,
                z.enum([
                  "posted",
                  "postedBundle",
                  "paid",
                  "paidBundle",
                  "listed",
                  "listedBundle",
                  "unchecked",
                  "uncheckedBundle",
                ]),
              )
              .refine(
                (m) =>
                  Object.keys(m).length > 0 && Object.keys(m).length <= 500,
              ),
          })
          .strict(),
      )
      .max(300)
      .refine(
        (a) => new Set(a.map((r) => r.title.toLowerCase())).size === a.length,
        "Duplicate campaign title",
      )
      .optional(),
    margins: z
      .object({ min: pct, max: pct, initial: pct })
      .refine(
        (m) => m.min <= m.initial && m.initial <= m.max,
        "Check margin range",
      ),
    tiers: z
      .array(tier)
      .min(1)
      .max(50)
      .refine(
        (a) =>
          new Set(a.map((t) => t.name.toLowerCase())).size === a.length &&
          a.every(
            (t) => t.repost < t.fee && (t.high == null || t.high >= t.fee),
          ),
        "Use unique labels, a fee above repost cost and a valid upper fee",
      ),
    signals: z.record(handle, z.string().trim().min(1).max(200)),
    hardware: z.array(handle).max(2000),
    shared: z.array(handle).max(2000),
    agreements: z
      .array(
        z.object({
          vendor: z.string().trim().min(1).max(80),
          rate: amount.positive().max(1000000),
          handles: z.array(handle).min(2).max(200),
        }),
      )
      .max(200)
      .default([])
      .refine((a) => {
        const all = a.flatMap((b) => b.handles);
        return new Set(all).size === all.length;
      }, "One agreement per handle"),
  })
  .strict();
export function isAdmin(email: string) {
  return (process.env.STUDIO_ADMIN_EMAILS || "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}
export async function workspace() {
  const latest = await prisma.studioPolicyRevision.findFirst({
    orderBy: { version: "desc" },
  });
  if (latest)
    return {
      version: latest.version,
      policy: schema.parse(JSON.parse(latest.payload)),
    };
  return {
    version: 0,
    policy: process.env.STUDIO_POLICY_JSON
      ? schema.parse(JSON.parse(process.env.STUDIO_POLICY_JSON))
      : null,
  };
}
export async function settings() {
  return (await workspace()).policy;
}
