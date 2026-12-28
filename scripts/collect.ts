// Writes experiments/<experiment>/runs/<run>/run.json from a T3 Code thread, and copies its result.
//
//   pnpm collect <experiment> <run> --thread <id> --name "GPT-6.2 Sol" --output <file.html>
//
// Reads the databases and session logs on this computer. It never changes them.

import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";

import { type Run, runSchema } from "../src/lib/schema.ts";

type Json = Record<string, any>;

interface ModelRequest {
  cacheRead: number;
  cacheWriteLong: number;
  cacheWriteShort: number;
  output: number;
  reasoning: number;
  uncached: number;
}

interface SessionLog {
  effort?: string;
  harnessVersion: string;
  requests: ModelRequest[];
  skills: string[];
}

interface Turn {
  end: number;
  start: number;
}

const HARNESS_NAMES: Record<string, string> = {
  claudeAgent: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
};

const home = homedir();
const t3Data = join(home, ".t3/userdata");

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: "string" },
    output: { type: "string" },
    "self-check": { type: "string" },
    thread: { type: "string" },
  },
});
const [experiment, runId] = positionals;

if (!experiment || !runId || !options.thread || !options.name) {
  fail("Usage: collect <experiment> <run> --thread <id> --name <model name>");
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function openReadOnly(path: string): DatabaseSync {
  return new DatabaseSync(path, { readOnly: true });
}

function readLines(path: string): Json[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function isInTurn(timestamp: number | string, turn: Turn): boolean {
  const time = new Date(timestamp).getTime();
  return time >= turn.start && time <= turn.end;
}

function maskHome(text: string): string {
  return text.replaceAll(home, "~");
}

/** The skill names in text such as ".../skills/humanizer/SKILL.md". */
function skillsReadFrom(text: string): string[] {
  return [...text.matchAll(/skills\/([\w-]+)\/SKILL\.md/g)].map(
    (match) => match[1],
  );
}

function readClaudeLog(sessionId: string, turn: Turn): SessionLog {
  const [path] = globSync(join(home, `.claude/projects/*/${sessionId}.jsonl`));
  if (!path) fail(`No Claude Code log for session ${sessionId}.`);

  const requests = new Map<string, ModelRequest>();
  const skills: string[] = [];
  let effort: string | undefined;
  let harnessVersion = "";

  for (const line of readLines(path)) {
    if (line.type !== "assistant" || !isInTurn(line.timestamp, turn)) continue;

    const { content, id, usage } = line.message;
    effort = line.effort ?? effort;
    harnessVersion = line.version ?? harnessVersion;
    // One request can span several lines. The last line has the final usage.
    requests.set(id, {
      cacheRead: usage.cache_read_input_tokens,
      cacheWriteLong: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
      cacheWriteShort: usage.cache_creation?.ephemeral_5m_input_tokens ?? 0,
      output: usage.output_tokens,
      reasoning: usage.output_tokens_details?.thinking_tokens ?? 0,
      uncached: usage.input_tokens,
    });

    for (const block of content) {
      if (block.type !== "tool_use") continue;
      // "visual-explainer:generate-slides" is a command of the skill before the colon.
      if (block.name === "Skill") skills.push(block.input.skill.split(":")[0]);
    }
  }

  return {
    effort,
    harnessVersion,
    requests: [...requests.values()],
    skills,
  };
}

function readCodexLog(sessionId: string, turn: Turn): SessionLog {
  const [path] = globSync(
    join(home, `.codex/sessions/*/*/*/*${sessionId}.jsonl`),
  );
  if (!path) fail(`No Codex log for session ${sessionId}.`);

  const requests: ModelRequest[] = [];
  const skills: string[] = [];
  let effort: string | undefined;
  let harnessVersion = "";
  let previousTotal = 0;

  for (const { payload, timestamp, type } of readLines(path)) {
    if (type === "session_meta") harnessVersion = payload.cli_version;
    if (!isInTurn(timestamp, turn)) continue;
    if (type === "turn_context") effort = payload.effort;

    if (payload?.type === "custom_tool_call") {
      skills.push(...skillsReadFrom(payload.input));
    }

    const total = payload?.info?.total_token_usage?.total_tokens;
    // Codex repeats the last count when only the rate limits change.
    if (payload?.type !== "token_count" || !total || total === previousTotal) {
      continue;
    }
    previousTotal = total;

    const usage = payload.info.last_token_usage;
    requests.push({
      cacheRead: usage.cached_input_tokens,
      cacheWriteLong: 0,
      cacheWriteShort: usage.cache_write_input_tokens ?? 0,
      output: usage.output_tokens,
      reasoning: usage.reasoning_output_tokens,
      uncached:
        usage.input_tokens -
        usage.cached_input_tokens -
        (usage.cache_write_input_tokens ?? 0),
    });
  }

  return { effort, harnessVersion, requests, skills };
}

function readOpenCodeLog(sessionId: string, turn: Turn): SessionLog {
  const database = openReadOnly(
    join(home, ".local/share/opencode/opencode.db"),
  );
  const session = database
    .prepare("select version from session_v2 where id = ?")
    .get(sessionId) as Json | undefined;
  if (!session) fail(`No OpenCode session ${sessionId}.`);

  const messages = database
    .prepare(
      "select data, time_created from session_message where session_id = ? and type = 'assistant' order by seq",
    )
    .all(sessionId) as Json[];
  const tools = database
    .prepare(
      "select data, time_created from session_part where session_id = ? and type = 'tool'",
    )
    .all(sessionId) as Json[];

  return {
    harnessVersion: session.version,
    requests: messages
      .filter((message) => isInTurn(message.time_created, turn))
      .map((message) => {
        const { cache, input, output, reasoning } = JSON.parse(
          message.data,
        ).tokens;
        return {
          cacheRead: cache.read,
          cacheWriteLong: 0,
          cacheWriteShort: cache.write,
          output: output + reasoning,
          reasoning,
          uncached: input,
        };
      }),
    skills: tools
      .filter((tool) => isInTurn(tool.time_created, turn))
      .map((tool) => JSON.parse(tool.data))
      .filter((tool) => (tool.name ?? tool.tool) === "skill")
      .map((tool) => tool.state.input.id),
  };
}

function contextOf(request: ModelRequest): number {
  return (
    request.uncached +
    request.cacheRead +
    request.cacheWriteLong +
    request.cacheWriteShort
  );
}

/** Some models charge more for a request whose context is over a limit. */
function longContextSuffix(rates: Json, context: number): string {
  const limits = Object.keys(rates)
    .map((key) => key.match(/^input_cost_per_token_above_(\d+)k_tokens$/)?.[1])
    .filter((limit) => limit !== undefined)
    .map(Number)
    .filter((limit) => context > limit * 1000);

  return limits.length > 0 ? `_above_${Math.max(...limits)}k_tokens` : "";
}

function listCost(request: ModelRequest, rates: Json): number {
  const suffix = longContextSuffix(rates, contextOf(request));
  const rate = (key: string): number => rates[key + suffix] ?? rates[key] ?? 0;

  return (
    request.uncached * rate("input_cost_per_token") +
    request.cacheRead * rate("cache_read_input_token_cost") +
    request.cacheWriteShort * rate("cache_creation_input_token_cost") +
    request.cacheWriteLong * rate("cache_creation_input_token_cost_above_1hr") +
    request.output * rate("output_cost_per_token")
  );
}

function sum(
  requests: ModelRequest[],
  count: (request: ModelRequest) => number,
): number {
  return requests.reduce((total, request) => total + count(request), 0);
}

const t3 = openReadOnly(join(t3Data, "statev2.sqlite"));
const providerThread = t3
  .prepare(
    "select driver, payload_json from orchestration_v2_projection_provider_threads where thread_id = ?",
  )
  .get(options.thread) as Json | undefined;
if (!providerThread) fail(`T3 Code has no thread ${options.thread}.`);

const threadRuns = t3
  .prepare(
    "select requested_at, completed_at, payload_json from orchestration_v2_projection_runs where thread_id = ? order by ordinal",
  )
  .all(options.thread) as Json[];
const [firstRun, ...followUps] = threadRuns;
if (!firstRun?.completed_at) fail("The first turn of the thread is not done.");

const { modelSelection, userMessageId } = JSON.parse(firstRun.payload_json);
const prompt = JSON.parse(
  (
    t3
      .prepare(
        "select payload_json from orchestration_v2_projection_messages where thread_id = ? and message_id = ?",
      )
      .get(options.thread, userMessageId) as Json
  ).payload_json,
).text;
const recordedUsage = JSON.parse(
  (
    t3
      .prepare(
        "select payload_json from orchestration_v2_projection_provider_turns where thread_id = ? order by ordinal limit 1",
      )
      .get(options.thread) as Json
  ).payload_json,
).turnTokenUsage;

const turn: Turn = {
  end: new Date(firstRun.completed_at).getTime(),
  start: new Date(firstRun.requested_at).getTime(),
};
const sessionId = JSON.parse(providerThread.payload_json).nativeThreadRef
  .nativeId;
const readers: Record<string, (id: string, turn: Turn) => SessionLog> = {
  claudeAgent: readClaudeLog,
  codex: readCodexLog,
  opencode: readOpenCodeLog,
};
const readLog = readers[providerThread.driver];
if (!readLog) fail(`No reader for the harness ${providerThread.driver}.`);
const log = readLog(sessionId, turn);

const input = sum(log.requests, contextOf);
const output = sum(log.requests, (request) => request.output);
if (
  input !== recordedUsage.inputTokens ||
  output !== recordedUsage.outputTokens
) {
  fail(
    `The session log has ${input} input and ${output} output tokens, but T3 Code recorded ${recordedUsage.inputTokens} and ${recordedUsage.outputTokens}.`,
  );
}

const rateKey = modelSelection.model.replace(/^opencode-go\//, "opencode_go/");
const rates = JSON.parse(
  readFileSync(join(t3Data, "usage-model-rates.json"), "utf8"),
).document[rateKey];
if (!rates) fail(`T3 Code has no price for ${rateKey}.`);

const perMillion = (price: number): number =>
  Number((price * 1_000_000).toFixed(4));
const effort =
  log.effort ??
  modelSelection.options?.find((option: Json) =>
    ["effort", "reasoningEffort", "variant"].includes(option.id),
  )?.value;
const cacheWrite = sum(
  log.requests,
  (request) => request.cacheWriteLong + request.cacheWriteShort,
);
const usesLongCache = log.requests.some(
  (request) => request.cacheWriteLong > 0,
);

const runFolder = join("experiments", experiment, "runs", runId);
const runFile = join(runFolder, "run.json");
const existing: Partial<Run> = existsSync(runFile)
  ? JSON.parse(readFileSync(runFile, "utf8"))
  : {};

const run: Run = runSchema.parse({
  basePrices: {
    cacheRead: perMillion(rates.cache_read_input_token_cost),
    ...(cacheWrite > 0 && {
      cacheWrite: perMillion(
        usesLongCache
          ? rates.cache_creation_input_token_cost_above_1hr
          : rates.cache_creation_input_token_cost,
      ),
    }),
    input: perMillion(rates.input_cost_per_token),
    output: perMillion(rates.output_cost_per_token),
  },
  code: existing.code ?? randomBytes(3).toString("hex"),
  durationSeconds: Number(((turn.end - turn.start) / 1000).toFixed(1)),
  effort: effort ?? "default",
  followUps: followUps.length,
  harness: HARNESS_NAMES[providerThread.driver],
  harnessVersion: log.harnessVersion,
  listCostUsd: Number(
    sum(log.requests, (request) => listCost(request, rates)).toFixed(4),
  ),
  modelId: modelSelection.model,
  name: options.name,
  prompt: maskHome(prompt),
  requests: log.requests.length,
  selfCheck: options["self-check"] ?? existing.selfCheck,
  skills: [...new Set(log.skills)].sort(),
  startedAt: firstRun.requested_at,
  tokens: {
    cacheRead: sum(log.requests, (request) => request.cacheRead),
    cacheWrite,
    input,
    largestContext: Math.max(...log.requests.map(contextOf)),
    output,
    reasoning: sum(log.requests, (request) => request.reasoning),
  },
});

const json = JSON.stringify(run, null, 2);
if (json.includes(home) || json.includes(userInfo().username)) {
  fail("The run still contains your home folder or user name.");
}

mkdirSync(join(runFolder, "output"), { recursive: true });
writeFileSync(runFile, `${json}\n`);
if (options.output) {
  copyFileSync(options.output, join(runFolder, "output/index.html"));
}
console.log(
  `${runId}: ${run.durationSeconds} s, $${run.listCostUsd}, ${run.requests} requests`,
);
