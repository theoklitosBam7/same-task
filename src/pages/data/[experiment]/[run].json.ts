import type { APIRoute, GetStaticPaths } from "astro";

import { getExperiments, getRuns, type PublicRun } from "@/lib/experiments";

export const getStaticPaths: GetStaticPaths = async () => {
  const paths = await Promise.all(
    (await getExperiments()).map(async (experiment) =>
      (await getRuns(experiment.id)).map((run) => ({
        params: { experiment: experiment.id, run: run.slug },
        props: { run },
      })),
    ),
  );
  return paths.flat();
};

export const GET: APIRoute<{ run: PublicRun }> = ({ props }) =>
  Response.json(props.run);
