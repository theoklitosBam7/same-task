// Runs after the build. Fails when a public file has private data, or when a file that visitors load before the results names a model or a harness.

import { readdirSync, readFileSync } from "node:fs";
import { homedir, hostname, userInfo } from "node:os";
import { join, sep } from "node:path";

const PRIVATE_PATTERNS = [
  /\/Users\/\w+/,
  /\/home\/\w+/,
  /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,
];
const TEXT_FILE = /\.(css|html|js|json|svg|txt|xml)$/;

const privateWords = [homedir(), hostname().replace(/\.local$/, "")];
// The user name can be part of a public address, so check it only as a folder.
privateWords.push(`/${userInfo().username}/`);

const problems: string[] = [];
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && TEXT_FILE.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const found = [
    ...privateWords.filter((word) => text.includes(word)),
    ...PRIVATE_PATTERNS.map((pattern) => text.match(pattern)?.[0]).filter(
      (match) => match !== undefined,
    ),
  ];
  for (const match of found) problems.push(`${file} contains "${match}"`);
}

for (const experiment of readdirSync("experiments")) {
  const runsFolder = join("experiments", experiment, "runs");
  const runs = readdirSync(runsFolder).map((slug) => ({
    ...JSON.parse(readFileSync(join(runsFolder, slug, "run.json"), "utf8")),
    slug,
  }));
  const secretWords = new Set(
    runs.flatMap(({ harness, modelId, name, slug }) => [
      harness,
      modelId,
      name,
      slug,
    ]),
  );
  const blindFiles = files.filter(
    (file) =>
      file === join("dist", "index.html") ||
      file === join("dist/experiments", experiment, "index.html") ||
      // The pages share these scripts and styles.
      file.startsWith(join("dist", "_astro") + sep) ||
      file.startsWith(join("dist/outputs", experiment) + sep),
  );

  for (const file of blindFiles) {
    const text = readFileSync(file, "utf8").toLowerCase();
    for (const word of secretWords) {
      if (text.includes(word.toLowerCase())) {
        problems.push(`${file} contains "${word}" before the reveal`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Checked ${files.length} public files: no private data, no names.`);
