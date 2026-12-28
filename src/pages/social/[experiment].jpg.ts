import type { APIRoute, GetStaticPaths } from "astro";

import { join } from "node:path";
import sharp from "sharp";

import { getExperiments, getRuns } from "@/lib/experiments";

// The frames in public/social.png. See scripts/social.html.
const COLUMNS = 3;
const FRAMES = 9;
const FRAME = { height: 129, width: 230 };
const GAP = 15;
const FIRST_FRAME = { left: 430, top: 106 };

export const getStaticPaths: GetStaticPaths = async () =>
  Promise.all(
    (await getExperiments()).map(async ({ data, id }) => ({
      params: { experiment: id },
      props: {
        previews: (await getRuns(id)).map(({ slug }) =>
          join(
            "experiments",
            id,
            "runs",
            slug,
            "previews",
            `${data.preview.cover}.webp`,
          ),
        ),
      },
    })),
  );

/** The image for links to an experiment. It shows the results, but no letters, because they are random. */
export const GET: APIRoute<{ previews: string[] }> = async ({ props }) => {
  const tiles = await Promise.all(
    props.previews.slice(0, FRAMES).map(async (path, index) => ({
      input: await sharp(path)
        .resize({ ...FRAME, position: "top" })
        .toBuffer(),
      left: FIRST_FRAME.left + (index % COLUMNS) * (FRAME.width + GAP),
      top: FIRST_FRAME.top + Math.floor(index / COLUMNS) * (FRAME.height + GAP),
    })),
  );
  const image = await sharp("public/social.png")
    .composite(tiles)
    .jpeg({ quality: 88 })
    .toBuffer();

  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/jpeg" },
  });
};
