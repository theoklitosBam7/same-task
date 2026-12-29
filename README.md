# Same Task

Several AI models get the same task, and every result is published. Visitors grade the results blind, then see the model, the time and the cost behind each one.

The site is at https://theoklitosbam7.github.io/same-task/. It is static, and grades and guesses stay in the visitor's browser.

## Run it

You need Node.js 26.15.1 or later and pnpm.

```sh
pnpm install
pnpm dev       # http://localhost:4321/same-task/
pnpm build     # type check, build, then check the public files
```

Each push to `main` publishes the site to GitHub Pages, if the checks in `.github/workflows/checks.yml` pass.

## Add an experiment

Each experiment is a folder. The site builds its pages from it.

```text
experiments/<experiment>/
  experiment.json          task, date, limits and reviews
  runs/<run>/
    run.json               model, effort, harness, prompt, time, tokens and cost
    output/index.html      the result, exactly as the model wrote it
    previews/1.webp        one image for each slide, page or state
```

1. Write `experiment.json`. Use `experiments/explain-dromograph-six-slides/` as the example. `src/lib/schema.ts` defines each field, and the build refuses a file that does not match it.
2. Collect each run from its T3 Code thread:

   ```sh
   pnpm collect <experiment> <run> --thread <thread-id> --name "GPT-6.2 Sol" --output <file.html>
   ```

   Add `--self-check "Looked at all 6 slides"` to say how the model checked its work. The script reads T3 Code's database and the logs of Claude Code, Codex or OpenCode on this computer. It covers the first turn of the thread, and it stops if the token counts in the two places differ.

3. Capture the previews. This needs [agent-browser](https://agent-browser.dev):

   ```sh
   pnpm capture <experiment>
   ```

For a run from another tool, write `run.json` by hand. `code` is six random characters (`a-z`, `0-9`) and must not hint at the model.

## Add a review

A review holds the grades of one model or person for every run, under `reviews` in `experiment.json`. The results page shows it.

1. Copy the results and their previews to folders named by `code`, outside this repository. Give the reviewer these folders, the task and the meaning of each grade from `src/lib/grades.ts`. Say which places name the makers or hold other grades, and ask the reviewer to stay out of them.
2. Check every factual error in the review against the result and its source.
3. Add the grades, with the reviewer's notes unchanged. In `conflict`, say if the reviewer made one of the results and if it graded without names. In `method`, say what it looked at and who confirmed the errors.

## What keeps the comparison fair

- Each visitor gets the results in a random order, with letters in place of names.
- Nothing that a visitor loads before the results page names a model or its harness. `scripts/check-dist.ts` fails the build if it does.
- Nobody edits a result, and poor results are published too.
- Every experiment lists its limits. A review says if the reviewer has a conflict of interest.

## Safety and privacy

- Results run their own scripts, so the site opens them in a sandboxed frame that cannot reach the site or its storage.
- Some results load fonts from Google when they open.
- The collector shortens your home folder to `~`. The build fails if a public file has an email address, a home folder or this computer's name.
- Do not publish raw session logs.

## License

The code of the site is under the [MIT License](LICENSE). The results in `experiments/` are the output of AI models.

Six of the decks in `explain-dromograph-six-slides` contain code from the slide template of [visual-explainer](https://github.com/nicobailon/visual-explainer), copyright (c) 2025 Nico Bailon, under the [MIT License](public/licenses/visual-explainer.txt).
