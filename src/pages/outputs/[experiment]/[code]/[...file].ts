import type { APIRoute, GetStaticPaths } from "astro";

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { extname, join } from "node:path";

import { getExperiments, getRuns } from "@/lib/experiments";

const PUBLIC_FOLDERS = ["output", "previews"];
const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

// Publishes the files of each run under its code, so an address never names the model.
export const getStaticPaths: GetStaticPaths = async () => {
  const paths = [];

  for (const experiment of await getExperiments()) {
    for (const run of await getRuns(experiment.id)) {
      const runFolder = join("experiments", experiment.id, "runs", run.slug);

      for (const folder of PUBLIC_FOLDERS) {
        const entries = await readdir(join(runFolder, folder), {
          recursive: true,
          withFileTypes: true,
        });
        for (const entry of entries.filter((item) => item.isFile())) {
          const path = join(entry.parentPath, entry.name);
          paths.push({
            params: {
              code: run.code,
              experiment: experiment.id,
              file: path.slice(runFolder.length + 1),
            },
            props: { path },
          });
        }
      }
    }
  }

  return paths;
};

export const GET: APIRoute<{ path: string }> = ({ props }) =>
  new Response(new Uint8Array(readFileSync(props.path)), {
    headers: {
      "Content-Type":
        CONTENT_TYPES[extname(props.path)] ?? "application/octet-stream",
    },
  });
