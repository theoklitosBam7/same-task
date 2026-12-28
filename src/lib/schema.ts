import { z } from "astro/zod";

import { GRADES } from "./grades.ts";

const gradeSchema = z.enum(GRADES);

export const experimentSchema = z.strictObject({
  title: z.string(),
  // One sentence that tells a visitor what the models had to make.
  summary: z.string(),
  // The task as most runs received it. Each run holds its own exact prompt.
  task: z.string(),
  date: z.iso.date(),
  subject: z.strictObject({ name: z.string(), href: z.url() }).optional(),
  // What one result is called, such as "deck" or "page".
  outputNoun: z.strictObject({ one: z.string(), many: z.string() }),
  // What one preview image shows, and the key that moves to the next one.
  preview: z.strictObject({
    noun: z.string(),
    count: z.number().int().positive(),
    advanceKey: z.string().optional(),
    // The preview shown first in the lineup.
    cover: z.number().int().positive(),
  }),
  // How to use a live result, such as "Use the arrow keys".
  liveHint: z.string().optional(),
  limits: z.array(z.string()).min(1),
  reviews: z.array(
    z.strictObject({
      by: z.string(),
      // Anything that can make this reviewer unfair.
      conflict: z.string().optional(),
      method: z.string(),
      verdicts: z.record(
        z.string(),
        z.strictObject({ grade: gradeSchema, note: z.string() }),
      ),
    }),
  ),
});

const priceSchema = z.strictObject({
  input: z.number(),
  cacheRead: z.number(),
  cacheWrite: z.number().optional(),
  output: z.number(),
});

export const runSchema = z.strictObject({
  // Used in public addresses before the reveal, so it must not hint at the model.
  code: z.string().regex(/^[a-z0-9]{6}$/),
  name: z.string(),
  modelId: z.string(),
  harness: z.string(),
  harnessVersion: z.string(),
  effort: z.string(),
  startedAt: z.iso.datetime(),
  prompt: z.string(),
  durationSeconds: z.number().positive(),
  requests: z.number().int().positive(),
  tokens: z.strictObject({
    // Every input token of every request, cached or not.
    input: z.number().int(),
    cacheRead: z.number().int(),
    cacheWrite: z.number().int(),
    // Includes reasoning.
    output: z.number().int(),
    reasoning: z.number().int(),
    largestContext: z.number().int(),
  }),
  // Calculated from the public API price list, never from a bill.
  listCostUsd: z.number().nonnegative(),
  // US dollars for a million tokens, before any surcharge for a long context.
  basePrices: priceSchema,
  skills: z.array(z.string()),
  // How the model checked its own result. Written by a person.
  selfCheck: z.string().optional(),
  // Later messages in the same thread. They are not part of the numbers above.
  followUps: z.number().int().nonnegative(),
});

export type Experiment = z.infer<typeof experimentSchema>;
export type Run = z.infer<typeof runSchema>;
