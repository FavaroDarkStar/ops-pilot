import type { ConversationMessage, RecallHit } from "../domain/types.js";

import { estimateTokens } from "./tokens.js";

export const DEFAULT_SUMMARY_BUDGET = 200;
export const DEFAULT_WINDOW_BUDGET = 1200;
export const DEFAULT_MEMORIES_BUDGET = 300;

export const CONTEXT_BUDGET_SUMMARY = "CONTEXT_BUDGET_SUMMARY";
export const CONTEXT_BUDGET_WINDOW = "CONTEXT_BUDGET_WINDOW";
export const CONTEXT_BUDGET_MEMORIES = "CONTEXT_BUDGET_MEMORIES";

export type BudgetSource = "default" | "env";
export type BudgetSection = "summary" | "window" | "memories";
export type CutRule = "never" | "oldest-first" | "lowest-score-first" | "truncate-end";
export type SectionKind =
  | "system"
  | "memories"
  | "summary"
  | "window"
  | "currentMessage";

export interface SectionBudget {
  section: BudgetSection;
  limit: number;
  source: BudgetSource;
  envName: string;
}

export interface ContextBudgets {
  summary: SectionBudget;
  window: SectionBudget;
  memories: SectionBudget;
}

export interface BuildInput {
  system?: string | null;
  memories?: RecallHit[];
  summary?: string | null;
  window?: ConversationMessage[];
  message: string;
  budgets?: ContextBudgets;
}

export interface AssembledPrompt {
  input: string;
  system: string;
  memories: string;
  summary: string;
  window: string;
  history: string;
  currentMessage: string;
  historyMessages: number;
  windowMessages: ConversationMessage[];
  memoryHits: RecallHit[];
}

interface TextSection {
  kind: "system" | "summary" | "currentMessage";
  cut: CutRule;
  budget: number | null;
  text: string;
}

interface WindowSection {
  kind: "window";
  cut: "oldest-first";
  budget: number;
  messages: ConversationMessage[];
}

interface MemorySection {
  kind: "memories";
  cut: "lowest-score-first";
  budget: number;
  hits: RecallHit[];
}

type PromptSection = TextSection | WindowSection | MemorySection;

function parseBudgetLimit(
  raw: string | undefined,
  fallback: number,
): { limit: number; source: BudgetSource } {
  if (raw === undefined) {
    return { limit: fallback, source: "default" };
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { limit: fallback, source: "default" };
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) {
    return { limit: fallback, source: "default" };
  }
  return { limit: value, source: "env" };
}

function sectionBudget(
  section: BudgetSection,
  envName: string,
  fallback: number,
  env: NodeJS.ProcessEnv,
): SectionBudget {
  const parsed = parseBudgetLimit(env[envName], fallback);
  return {
    section,
    limit: parsed.limit,
    source: parsed.source,
    envName,
  };
}

export function defaultContextBudgets(): ContextBudgets {
  return readContextBudgets({});
}

export function readContextBudgets(
  env: NodeJS.ProcessEnv = process.env,
): ContextBudgets {
  return {
    summary: sectionBudget(
      "summary",
      CONTEXT_BUDGET_SUMMARY,
      DEFAULT_SUMMARY_BUDGET,
      env,
    ),
    window: sectionBudget(
      "window",
      CONTEXT_BUDGET_WINDOW,
      DEFAULT_WINDOW_BUDGET,
      env,
    ),
    memories: sectionBudget(
      "memories",
      CONTEXT_BUDGET_MEMORIES,
      DEFAULT_MEMORIES_BUDGET,
      env,
    ),
  };
}

export function formatMemories(hits: RecallHit[]): string {
  if (hits.length === 0) {
    return "";
  }
  return [
    "Memórias relevantes:",
    ...hits.map((hit) => `- [${hit.id}] ${hit.fact}`),
  ].join("\n");
}

export function formatSummary(body: string): string {
  const trimmed = body.trim();
  if (trimmed.length === 0) {
    return "";
  }
  return ["Resumo da conversa:", trimmed].join("\n");
}

export function formatWindow(messages: ConversationMessage[]): string {
  if (messages.length === 0) {
    return "";
  }
  return [
    "Histórico da conversa:",
    ...messages.map((entry) => `${entry.role}: ${entry.content}`),
  ].join("\n");
}

export function formatCurrentMessage(message: string): string {
  return ["Pedido atual:", message].join("\n");
}

function compareDropOrder(left: RecallHit, right: RecallHit): number {
  if (left.score !== right.score) {
    return left.score - right.score;
  }
  const byTime = left.createdAt.getTime() - right.createdAt.getTime();
  if (byTime !== 0) {
    return byTime;
  }
  return left.id.localeCompare(right.id);
}

function fitWindow(
  messages: ConversationMessage[],
  budget: number,
): ConversationMessage[] {
  let kept = messages.slice();
  while (
    kept.length > 1 &&
    estimateTokens(formatWindow(kept)) > budget
  ) {
    kept = kept.slice(1);
  }
  return kept;
}

function fitMemories(hits: RecallHit[], budget: number): RecallHit[] {
  let kept = hits.slice();
  while (kept.length > 1 && estimateTokens(formatMemories(kept)) > budget) {
    const drop = [...kept].sort(compareDropOrder)[0];
    if (drop === undefined) {
      break;
    }
    kept = kept.filter((hit) => hit.id !== drop.id);
  }
  return kept;
}

function fitSummary(body: string, budget: number): string {
  const trimmed = body.trim();
  if (trimmed.length === 0 || budget <= 0) {
    return "";
  }
  let candidate = trimmed;
  while (
    candidate.length > 0 &&
    estimateTokens(formatSummary(candidate)) > budget
  ) {
    candidate = candidate.slice(0, -1);
  }
  return candidate.trimEnd();
}

function fitToBudget(section: PromptSection): PromptSection {
  if (section.cut === "never" || section.budget === null) {
    return section;
  }
  if (section.kind === "window") {
    return { ...section, messages: fitWindow(section.messages, section.budget) };
  }
  if (section.kind === "memories") {
    return { ...section, hits: fitMemories(section.hits, section.budget) };
  }
  if (section.kind === "summary") {
    return { ...section, text: fitSummary(section.text, section.budget) };
  }
  return section;
}

function assemble(
  fitted: PromptSection[],
  message: string,
): AssembledPrompt {
  const system = fitted.find((section) => section.kind === "system");
  const memories = fitted.find((section) => section.kind === "memories");
  const summary = fitted.find((section) => section.kind === "summary");
  const window = fitted.find((section) => section.kind === "window");

  const systemText = system?.kind === "system" ? system.text : "";
  const memoryHits = memories?.kind === "memories" ? memories.hits : [];
  const windowMessages = window?.kind === "window" ? window.messages : [];
  const summaryBody = summary?.kind === "summary" ? summary.text : "";
  const memoriesText = formatMemories(memoryHits);
  const summaryText = formatSummary(summaryBody);
  const windowText = formatWindow(windowMessages);
  const history = [summaryText, windowText]
    .filter((block) => block.length > 0)
    .join("\n\n");

  const simpleTurn =
    systemText.length === 0 &&
    memoriesText.length === 0 &&
    history.length === 0;
  const currentMessage = simpleTurn ? message : formatCurrentMessage(message);

  if (simpleTurn) {
    return {
      input: message,
      system: "",
      memories: "",
      summary: "",
      window: "",
      history: "",
      currentMessage,
      historyMessages: 0,
      windowMessages: [],
      memoryHits: [],
    };
  }

  const lines: string[] = [];
  if (systemText.length > 0) {
    lines.push(systemText, "");
  }
  if (memoriesText.length > 0) {
    lines.push(memoriesText, "");
  }
  if (history.length > 0) {
    lines.push(history, "");
  }
  lines.push(currentMessage);

  return {
    input: lines.join("\n"),
    system: systemText,
    memories: memoriesText,
    summary: summaryText,
    window: windowText,
    history,
    currentMessage,
    historyMessages: windowMessages.length,
    windowMessages,
    memoryHits,
  };
}

export function buildContext(input: BuildInput): AssembledPrompt {
  const budgets = input.budgets ?? readContextBudgets();
  const systemText = input.system?.trim() ?? "";
  const summaryBody = input.summary?.trim() ?? "";
  const window = input.window ?? [];
  const memories = input.memories ?? [];

  const sections: PromptSection[] = [
    {
      kind: "system",
      cut: "never",
      budget: null,
      text: systemText,
    },
    {
      kind: "memories",
      cut: "lowest-score-first",
      budget: budgets.memories.limit,
      hits: memories,
    },
    {
      kind: "summary",
      cut: "truncate-end",
      budget: budgets.summary.limit,
      text: summaryBody,
    },
    {
      kind: "window",
      cut: "oldest-first",
      budget: budgets.window.limit,
      messages: window,
    },
  ];

  const fitted = sections.map(fitToBudget);
  return assemble(fitted, input.message);
}
