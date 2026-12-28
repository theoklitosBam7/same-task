# Same Task

A static site where visitors grade the results of several AI models **blind**, then see who made them. `README.md` has the folder layout, the commands and the steps to add an experiment.

## Blind

Until a visitor opens the results page, a run is only a letter and its six-character `code`. The home page, the grading page and every file they load must stay free of model names, harness names and run folder names.

`scripts/check-dist.ts` fails the build when one of them has such a name. When a page starts to load files from a new place, add that place to `blindFiles` in the script. It reads only text, so look at each new or changed image yourself, such as the ones for shared links in `dist/social/`.

Letters are random for each visitor and stored in their browser with their grades, under the experiment's folder name and the run codes. Keep both unchanged after an experiment is published, or visitors lose their grades.

## Evidence

- `runs/*/output/` stays byte for byte as the model wrote it, faults included. Fix a wrong preview with `pnpm capture`.
- `run.json` comes from `pnpm collect`. Running it again keeps `code` and `selfCheck` and replaces every other field, so put a correction in the script, not in the file.
- Cost is a calculation from public API prices. Describe it that way wherever it is explained, because nobody paid it.
- Before you ask a model or a person to grade results, or edit `reviews` in `experiment.json`, read [Add a review](README.md#add-a-review).
- Results run code that nobody has reviewed. The live frame has `sandbox="allow-scripts"` alone: adding `allow-same-origin` would give them the visitor's grades.

## Code

- The site must work for any experiment. Take words such as "deck" and "slide", and the number of previews, from `experiment.json`.
- Scripts in the browser import from `src/lib/grades.ts`, `letters.ts` and `format.ts`. Importing values from `schema.ts` or `experiments.ts` would send the validator to every visitor.
- Node runs `scripts/*.ts` directly, without the `@/` alias. `schema.ts` and what it imports therefore use relative paths that end in `.ts`.
- Colors are `light-dark()` tokens in `src/styles/global.css`, because the theme button switches only `color-scheme`.
- The image for shared links repeats the name, heading, fonts and light colors of the home page. When one of them changes, make `public/social.png` again from `scripts/social.html`. The build adds the previews of each experiment to it.
- Links to other sites open in a new tab. Links inside the site do not.

## Verify

1. Run `pnpm lint`, which rewrites files and sorts object keys, imports and JSX props. Then run `pnpm build`.
2. For a visible change, look at each page you changed, in light and dark, with and without grades, at 1280×800 and 390×844. On the grading page also use 1280×720 and "Compare with". The grade buttons must be on the first screen, in one row on a desktop.
3. For a change to routes, addresses or `astro.config.ts`, open the pages and a live result in both `pnpm dev` and `pnpm preview`. The dev server can refuse an address that works in the built site.

Astro runs one dev server and one preview server per project. If one is already running, use it and leave it running. Stop only a server that you started.

Commit or push only when the user asks. A push to `main` publishes the site. `main` accepts only signed commits and no force push, so fix a mistake with a new commit.
