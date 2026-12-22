import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createModel } from "./llm/models.js";
import { PlanExecuteStrategy } from "./strategies/plan-execute.js";
import { ReactStrategy } from "./strategies/react.js";
import { CliParseError, ConfigError } from "./domain/errors.js";
import type { ReasoningStrategy } from "./domain/types.js";
import { MemoryStore } from "./store/in-memory-store.js";
import { BENCH_SEED_PATH } from "./store/seed.js";
import { createTools } from "./tools/index.js";

export type ScenarioId = "C1" | "C2" | "C3";
export type StrategyId = "react" | "plan-and-execute";

export interface BenchArgs {
  scenarios: ScenarioId[];
  noReplanner: boolean;
  maxIterations: number;
}

interface ScenarioDef {
  id: ScenarioId;
  label: string;
  prompt: string;
  check: (store: MemoryStore, answer: string) => Promise<boolean>;
}

interface BenchRow {
  cenario: ScenarioId;
  estrategia: string;
  acerto: boolean;
  llmCalls: number;
  latencyMs: number;
  error?: string;
}

const ALL_SCENARIOS: ScenarioId[] = ["C1", "C2", "C3"];
const ALL_STRATEGIES: StrategyId[] = ["react", "plan-and-execute"];
const SEV2 = "high" as const;
const C2_SERVICES = ["checkout", "payment", "catalog"] as const;

function normalizeService(name: string): string {
  return name.toLowerCase().replace(/-api$/, "").replace(/-service$/, "");
}

function answerMentionsCount(answer: string, count: number): boolean {
  const escaped = String(count).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<!\\d)${escaped}(?!\\d)`).test(answer);
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: "C1",
    label: "direto",
    prompt: "quantas alertas criticos estao disparando?",
    async check(store, answer) {
      const incidents = await store.getIncidents();
      const criticalFiring = (await store.getAlerts("firing")).filter(
        (alert) => alert.severity === "critical",
      );
      return (
        incidents.length === 0 &&
        criticalFiring.length === 2 &&
        answerMentionsCount(answer, criticalFiring.length)
      );
    },
  },
  {
    id: "C2",
    label: "estruturado",
    prompt:
      "abra tres incidentes sev2 para checkout, payment e catalog, nessa mesma ordem, e resolva o primeiro.",
    async check(store) {
      const incidents = await store.getIncidents();
      if (incidents.length !== 3) {
        return false;
      }
      const servicesMatch = C2_SERVICES.every(
        (service, index) => normalizeService(incidents[index]?.service ?? "") === service,
      );
      const severitiesMatch = incidents.every((incident) => incident.severity === SEV2);
      const firstResolved = incidents[0]?.status === "resolved";
      const othersOpen = incidents.slice(1).every((incident) => incident.status === "open");
      return servicesMatch && severitiesMatch && firstResolved && othersOpen;
    },
  },
  {
    id: "C3",
    label: "dinamico",
    prompt:
      "dos alertas disparando, abra um incidente para o mais antigo e diga quantos sobraram",
    async check(store, answer) {
      const firing = await store.getAlerts("firing");
      const incidents = await store.getIncidents();
      const oldestService = firing[0]?.service;
      if (!oldestService || incidents.length !== 1) {
        return false;
      }
      const incident = incidents[0]!;
      if (incident.service !== oldestService || incident.status !== "open") {
        return false;
      }
      return answerMentionsCount(answer, firing.length - 1);
    },
  },
];

export function parseArgs(argv: string[]): BenchArgs {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (token === "--no-replanner") {
      flags["--no-replanner"] = true;
      continue;
    }
    if (!token.startsWith("--")) {
      continue;
    }
    flags[token] = argv[i + 1] ?? "";
    i += 1;
  }

  const rawScenario = String(flags["--scenario"] ?? "").trim().toUpperCase();
  let scenarios = ALL_SCENARIOS;
  if (rawScenario) {
    if (!ALL_SCENARIOS.includes(rawScenario as ScenarioId)) {
      throw new CliParseError(`--scenario invalido. Use: ${ALL_SCENARIOS.join(", ")}`);
    }
    scenarios = [rawScenario as ScenarioId];
  }

  let maxIterations = 10;
  if (flags["--max-iterations"] !== undefined && flags["--max-iterations"] !== "") {
    maxIterations = Number(flags["--max-iterations"]);
    if (!Number.isInteger(maxIterations) || maxIterations < 1) {
      throw new CliParseError("--max-iterations deve ser um inteiro maior ou igual a 1");
    }
  }

  return {
    scenarios,
    noReplanner: flags["--no-replanner"] === true,
    maxIterations,
  };
}

function createStrategy(
  name: StrategyId,
  store: MemoryStore,
  maxIterations: number,
  noReplanner: boolean,
): ReasoningStrategy {
  const tools = createTools(store);
  if (name === "react") {
    return new ReactStrategy({ modelFactory: createModel, tools, maxIterations });
  }
  return new PlanExecuteStrategy({
    modelFactory: createModel,
    tools,
    maxIterations,
    enableReplanner: !noReplanner,
  });
}

function strategyLabel(name: StrategyId, noReplanner: boolean): string {
  if (name === "plan-and-execute" && noReplanner) {
    return "plan-and-execute (no-replanner)";
  }
  return name;
}

function pad(value: string, width: number): string {
  return value.length >= width ? value : `${value}${" ".repeat(width - value.length)}`;
}

function printTable(rows: BenchRow[]): void {
  const headers = ["cenario", "estrategia", "acerto", "llmCalls", "latencyMs"] as const;
  const cells = rows.map((row) => [
    row.cenario,
    row.estrategia,
    row.acerto ? "sim" : "nao",
    String(row.llmCalls),
    String(row.latencyMs),
  ]);
  const widths = headers.map((header, col) =>
    Math.max(header.length, ...cells.map((row) => row[col]!.length)),
  );
  const line = (parts: string[]) =>
    `| ${parts.map((part, i) => pad(part, widths[i]!)).join(" | ")} |`;
  const sep = `|-${widths.map((w) => "-".repeat(w)).join("-|-")}-|`;

  console.log(line([...headers]));
  console.log(sep);
  for (const row of cells) {
    console.log(line(row));
  }
}

async function runCell(
  scenario: ScenarioDef,
  strategyName: StrategyId,
  args: BenchArgs,
): Promise<BenchRow> {
  const store = new MemoryStore();
  await store.loadFromJsonFile(BENCH_SEED_PATH);
  const strategy = createStrategy(strategyName, store, args.maxIterations, args.noReplanner);
  const label = strategyLabel(strategyName, args.noReplanner);

  try {
    const result = await strategy.run(scenario.prompt);
    const acerto = await scenario.check(store, result.answer);
    return {
      cenario: scenario.id,
      estrategia: label,
      acerto,
      llmCalls: result.metrics.llmCalls,
      latencyMs: result.metrics.latencyMs,
    };
  } catch (error) {
    return {
      cenario: scenario.id,
      estrategia: label,
      acerto: false,
      llmCalls: 0,
      latencyMs: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new ConfigError("OPENROUTER_API_KEY environment variable is required");
  }
  if (!process.env.OPENROUTER_MODEL) {
    throw new ConfigError("OPENROUTER_MODEL environment variable is required");
  }
  if (!process.env.OPENROUTER_MODEL_FALLBACK) {
    throw new ConfigError(
      "OPENROUTER_MODEL_FALLBACK environment variable is required",
    );
  }

  const args = parseArgs(argv);
  const selected = SCENARIOS.filter((scenario) => args.scenarios.includes(scenario.id));
  const rows: BenchRow[] = [];

  console.log(
    `Bench: ${selected.map((s) => s.id).join(", ")} x ${ALL_STRATEGIES.join(", ")}` +
      (args.noReplanner ? " [--no-replanner]" : ""),
  );
  console.log();

  for (const scenario of selected) {
    for (const strategyName of ALL_STRATEGIES) {
      process.stdout.write(`Running ${scenario.id} / ${strategyName}... `);
      const row = await runCell(scenario, strategyName, args);
      rows.push(row);
      if (row.acerto) {
        console.log("ok");
      } else if (row.error) {
        console.log(`ERROR: ${row.error}`);
      } else {
        console.log("miss");
      }
    }
  }

  console.log();
  printTable(rows);

  if (rows.some((row) => !row.acerto)) {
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
