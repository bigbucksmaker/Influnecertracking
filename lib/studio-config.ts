import { z } from "zod";
const amount = z.number().int().min(0).max(10000000);
const seats = z.number().int().min(1).max(200);
export const tier = z
  .object({
    name: z.string().min(1).max(20),
    fee: amount.positive(),
    repost: amount,
    min: seats,
    max: seats,
    aim: seats,
    high: amount.optional(),
  })
  .refine((t) => t.min <= t.aim && t.aim <= t.max);
export function settings() {
  try {
    return z
      .object({
        margins: z
          .object({
            min: z.number().int().min(0),
            max: z.number().int().max(100),
            initial: z.number().int(),
          })
          .refine((m) => m.min <= m.initial && m.initial <= m.max),
        tiers: z.array(tier).min(1),
        signals: z.record(z.string()),
        shared: z.array(z.string()),
        hardware: z.array(z.string()),
      })
      .parse(JSON.parse(process.env.STUDIO_POLICY_JSON || ""));
  } catch {
    return null;
  }
}
