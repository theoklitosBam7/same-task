import { getCollection } from "astro:content";

import type { Run } from "@/lib/schema";

export interface PublicRun extends Run {
  /** The folder name of the run. */
  slug: string;
}

export async function getExperiments() {
  const experiments = await getCollection("experiments");
  return experiments.sort((a, b) => b.data.date.localeCompare(a.data.date));
}

/** The runs of an experiment, ordered by code so that the order says nothing about the model. */
export async function getRuns(experiment: string): Promise<PublicRun[]> {
  const runs = await getCollection("runs", ({ id }) =>
    id.startsWith(`${experiment}/`),
  );
  return runs
    .map(({ data, id }) => ({ ...data, slug: id.split("/")[1] }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function sitePath(path = ""): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path}`;
}

export function previewPath(
  experiment: string,
  code: string,
  number: number,
): string {
  return sitePath(`outputs/${experiment}/${code}/previews/${number}.webp`);
}

export function outputPath(experiment: string, code: string): string {
  return sitePath(`outputs/${experiment}/${code}/output/index.html`);
}
