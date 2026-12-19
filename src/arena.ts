import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { createModel } from "./llm/factory.js";
import { PlanExecuteStrategy } from "./strategies/plan-execute.js";
import { ReactStrategy } from "./strategies/react.js";
import { withReflection } from "./strategies/reflect.js";
import { CliParseError, ConfigError } from "./domain/errors.js";
import type { ReasoningStrategy, TraceEvent } from "./domain/types.js";
import { RUNTIME_JSON_PATH, SEED_JSON_PATH } from "./store/json-document.js";
import { JsonFileStore } from "./store/json-store.js";
import { MemoryStore } from "./store/in-memory-store.js";
import type { IStore } from "./store/store.js";
import { createTools } from "./tools/index.js";

export type StrategyName =
  | "react"
  | "plan-and-execute"
  | "reflect:react"
  | "reflect:plan-and-execute";

export interface ArenaArgs {
  strategies: StrategyName[];
  input: string;
  maxIterations: number;
}

const VALID_STRATEGIES = new Set<StrategyName>([
  "react",
  "plan-and-execute",
  "reflect:react",
  "reflect:plan-and-execute",
]);
const STRATEGIES_HELP =
  "Informe --strategies com um ou mais de: react, plan-and-execute, reflect:react, reflect:plan-and-execute";
const DEFAULT_INPUT = "Quais serviços têm alertas ativos?";

const argsSchema = z.object({
  strategies: z
    .array(z.enum(["react", "plan-and-execute", "reflect:react", "reflect:plan-and-execute"]))
    .min(1),
  input: z.string().min(1),
  maxIterations: z.number().int().min(1),
});

export function parseArgs(argv: string[]): ArenaArgs {
  const flags: Record<string, string> = {};
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      continue;
    }
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    flags[token] = argv[i + 1] ?? "";
    i += 1;
  }

  const rawStrategies = (flags["--strategies"] ?? "").trim();
  const strategies = rawStrategies
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (
    strategies.length === 0 ||
    strategies.some((name) => !VALID_STRATEGIES.has(name as StrategyName))
  ) {
    throw new CliParseError(STRATEGIES_HELP);
  }

  const flagInput = flags["--input"]?.trim() ?? "";
  const positionalInput = positional.join(" ").trim();
  const input = flagInput || positionalInput || DEFAULT_INPUT;

  let maxIterations = 10;
  if (flags["--max-iterations"] !== undefined && flags["--max-iterations"] !== "") {
    maxIterations = Number(flags["--max-iterations"]);
    if (!Number.isInteger(maxIterations) || maxIterations < 1) {
      throw new CliParseError("--max-iterations deve ser um inteiro maior ou igual a 1");
    }
  }

  try {
    return argsSchema.parse({
      strategies,
      input,
      maxIterations,
    });
  } catch {
    throw new CliParseError(STRATEGIES_HELP);
  }
}

function formatTraceEvent(event: TraceEvent): string {
  if (event.type === "action") {
    const args = JSON.stringify(event.toolArgs ?? {});
    return `[action]      ${event.tool ?? "unknown"}(${args})`;
  }
  return `[${event.type}]      ${event.content}`;
}

function printHeader(strategyName: string): void {
  console.log("════════════════════════════════════════");
  console.log(`Strategy: ${strategyName}`);
  console.log("════════════════════════════════════════");
  console.log();
}

function printResult(name: string, result: Awaited<ReturnType<ReasoningStrategy["run"]>>): void {
  printHeader(name);
  console.log("── Trace ──────────────────────────────");
  for (const event of result.trace) {
    console.log(formatTraceEvent(event));
  }
  console.log();
  console.log("── Metrics ────────────────────────────");
  console.log(`LLM calls:   ${result.metrics.llmCalls}`);
  console.log(`Latency:     ${result.metrics.latencyMs} ms`);
  console.log();
  console.log("── Answer ─────────────────────────────");
  console.log(result.answer);
  console.log();
}

async function createStore(): Promise<IStore> {
  try {
    const store = new JsonFileStore(RUNTIME_JSON_PATH);
    await store.load();
    return store;
  } catch {
    const store = new MemoryStore();
    await store.loadFromJsonFile(SEED_JSON_PATH);
    return store;
  }
}

function createBaseStrategy(
  name: "react" | "plan-and-execute",
  tools: ReturnType<typeof createTools>,
  maxIterations: number,
): ReasoningStrategy {
  if (name === "react") {
    return new ReactStrategy({ modelFactory: createModel, tools, maxIterations });
  }
  return new PlanExecuteStrategy({ modelFactory: createModel, tools, maxIterations });
}

export function createStrategy(
  name: StrategyName,
  tools: ReturnType<typeof createTools>,
  maxIterations: number,
): ReasoningStrategy {
  if (name === "reflect:react") {
    return withReflection(createBaseStrategy("react", tools, maxIterations), {
      modelFactory: createModel,
    });
  }
  if (name === "reflect:plan-and-execute") {
    return withReflection(createBaseStrategy("plan-and-execute", tools, maxIterations), {
      modelFactory: createModel,
    });
  }
  return createBaseStrategy(name, tools, maxIterations);
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);

  if (!process.env.OPENROUTER_API_KEY) {
    throw new ConfigError("OPENROUTER_API_KEY environment variable is required");
  }
  if (!process.env.OPENROUTER_MODEL) {
    throw new ConfigError("OPENROUTER_MODEL environment variable is required");
  }

  const store = await createStore();
  const tools = createTools(store);
  let hadErrors = false;

  for (const strategyName of args.strategies) {
    try {
      const strategy = createStrategy(strategyName, tools, args.maxIterations);
      const result = await strategy.run(args.input);
      printResult(strategyName, result);
    } catch (error) {
      hadErrors = true;
      printHeader(strategyName);
      console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
      console.log();
    }
  }

  if (hadErrors) {
    process.exitCode = 1;
  }
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(currentFile)) {
  main().catch((error) => {
    console.error(error instanceof Error ? `Error: ${error.message}` : String(error));
    process.exit(1);
  });
}
