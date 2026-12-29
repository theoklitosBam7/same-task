// Saves preview images of each result: experiments/<experiment>/runs/<run>/previews/<n>.webp
//
//   pnpm capture <experiment> [run]
//
// Needs the agent-browser command: npm i -g agent-browser && agent-browser install

import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import sharp from "sharp";

import { experimentSchema } from "../src/lib/schema.ts";

const BROWSERS_AT_ONCE = 4;
const runCommand = promisify(execFile);

const [experiment, onlyRun] = process.argv.slice(2);
if (!experiment) {
  console.error("Usage: capture <experiment> [run]");
  process.exit(1);
}

const folder = join("experiments", experiment);
const { preview } = experimentSchema.parse(
  JSON.parse(readFileSync(join(folder, "experiment.json"), "utf8")),
);
const temporary = mkdtempSync(join(tmpdir(), "same-task-"));

async function capture(run: string): Promise<void> {
  const browser = (...command: string[]) =>
    runCommand("agent-browser", [
      "--session",
      `same-task-${run}`,
      "--allow-file-access",
      ...command,
    ]);
  const previews = join(folder, "runs", run, "previews");
  mkdirSync(previews, { recursive: true });

  try {
    await browser("open", "about:blank");
    await browser("set", "viewport", "1280", "720");
    // The theme of the live frame in LiveViewer.astro, on every computer.
    await browser("set", "media", "dark");
    await browser(
      "open",
      `file://${resolve(folder, "runs", run, "output/index.html")}`,
    );
    await wait(1500);

    for (let number = 1; number <= preview.count; number++) {
      const screenshot = join(temporary, `${run}-${number}.png`);
      await browser("screenshot", screenshot);
      await sharp(screenshot)
        .webp({ quality: 82 })
        .toFile(join(previews, `${number}.webp`));

      if (preview.advanceKey && number < preview.count) {
        await browser("press", preview.advanceKey);
        // Wait for the transition between slides.
        await wait(1000);
      }
    }
  } finally {
    await browser("close");
  }
  console.log(`${run}: ${preview.count} previews`);
}

const waiting = onlyRun ? [onlyRun] : readdirSync(join(folder, "runs"));

async function captureNext(): Promise<void> {
  for (let run = waiting.shift(); run; run = waiting.shift()) {
    await capture(run);
  }
}

await Promise.all(Array.from({ length: BROWSERS_AT_ONCE }, captureNext));
