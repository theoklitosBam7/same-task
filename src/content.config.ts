import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

import { experimentSchema, runSchema } from "@/lib/schema";

const experiments = defineCollection({
  loader: glob({
    base: "./experiments",
    generateId: ({ entry }) => entry.split("/")[0],
    pattern: "*/experiment.json",
  }),
  schema: experimentSchema,
});

// The id is "<experiment>/<run>".
const runs = defineCollection({
  loader: glob({
    base: "./experiments",
    generateId: ({ entry }) => entry.replace(/\/runs\/([^/]+)\/.*/, "/$1"),
    pattern: "*/runs/*/run.json",
  }),
  schema: runSchema,
});

export const collections = { experiments, runs };
