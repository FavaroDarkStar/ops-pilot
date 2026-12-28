import type { StructuredToolInterface } from "@langchain/core/tools";

import type { TraceEvent } from "../domain/types.js";
import { promptTokensFromUsage } from "../context/tokens.js";
import type { ResilientChatModel } from "../llm/models.js";
import { ReactStrategy } from "../strategies/react.js";
import { OPEN_INCIDENT_TOOL_NAME } from "../tools/open-incident.js";
import { RESOLVE_INCIDENT_TOOL_NAME } from "../tools/resolve-incident.js";
import { LIST_ALERTS_TOOL_NAME } from "../tools/list-alerts.js";

import { blackboardAsText, type Blackboard } from "./blackboard.js";

export const ANALYST_PROMPT = [
  "Você é o ANALISTA do plantão. Sua única função: produzir diagnóstico FACTUAL do estado atual, com as ferramentas de leitura.",
  "Liste: alertas disparando (com data e severidade), incidentes recentes (abertos e resolvidos), runbooks relevantes, status dos provedores, janelas/fatos conhecidos do time.",
  "NÃO proponha soluções. NÃO abra nem resolva nada.",
  "Formato: tópicos telegráficos. Seja cético: se um dado não está nas observações, não afirme.",
].join(" ");

export const PLANNER_PROMPT = [
  "Você é o PLANEJADOR do plantão. Monte um plano curto e ordenado a partir do quadro e do briefing.",
  "Não use ferramentas. Não execute. Não invente fatos fora do quadro.",
].join(" ");

export const EXECUTOR_PROMPT = [
  "Você é o EXECUTOR do plantão. Execute o briefing e o plano do quadro.",
  "Pode consultar o estado e abrir ou resolver incidentes. Mutações exigem aprovação humana; não tente contornar isso.",
].join(" ");

const READ_TOOL_NAMES = new Set([
  LIST_ALERTS_TOOL_NAME,
  "list_incidents",
  "consultar_runbook",
  "check_provider_status",
]);

const MUTATING_TOOL_NAMES = new Set([
  OPEN_INCIDENT_TOOL_NAME,
  RESOLVE_INCIDENT_TOOL_NAME,
]);

export type RoleFn = (input: {
  input: string;
  brief: string;
  blackboard: Blackboard;
}) => Promise<{
  text: string;
  trace: TraceEvent[];
  llmCalls: number;
  promptTokens: number;
}>;

function toolNameOf(tool: StructuredToolInterface): string {
  return tool.name;
}

export function selectAnalystTools(
  tools: StructuredToolInterface[],
): StructuredToolInterface[] {
  return tools.filter((tool) => READ_TOOL_NAMES.has(toolNameOf(tool)));
}

export function selectPlannerTools(): StructuredToolInterface[] {
  return [];
}

export function selectExecutorTools(
  tools: StructuredToolInterface[],
): StructuredToolInterface[] {
  return tools.filter(
    (tool) =>
      READ_TOOL_NAMES.has(toolNameOf(tool)) ||
      MUTATING_TOOL_NAMES.has(toolNameOf(tool)),
  );
}

function textFromInvoke(output: unknown): string {
  if (typeof output === "string") {
    return output;
  }
  if (output && typeof output === "object" && "content" in output) {
    const content = (output as { content: unknown }).content;
    if (typeof content === "string") {
      return content;
    }
  }
  return String(output ?? "");
}

function roleUserMessage(
  prompt: string,
  brief: string,
  blackboard: Blackboard,
): string {
  return [
    prompt,
    "",
    `Briefing: ${brief}`,
    "",
    blackboardAsText(blackboard),
  ].join("\n");
}

export function createAnalystRole(
  tools: StructuredToolInterface[],
  modelFactory: () => ResilientChatModel,
): RoleFn {
  const filtered = selectAnalystTools(tools);
  return async ({ brief, blackboard, input }) => {
    const trace: TraceEvent[] = [];
    const observations: string[] = [];
    const reads: Array<{ name: string; args: Record<string, string> }> = [
      { name: "list_alerts", args: { status: "firing" } },
      { name: "list_incidents", args: { status: "all" } },
    ];
    for (const read of reads) {
      const tool = filtered.find((item) => item.name === read.name);
      if (!tool) {
        continue;
      }
      trace.push({
        type: "action",
        content: `${read.name}(${JSON.stringify(read.args)})`,
        tool: read.name,
        toolArgs: read.args,
      });
      const observation = String(await tool.invoke(read.args));
      observations.push(`- ${read.name}: ${observation}`);
      trace.push({ type: "observation", content: observation });
    }
    void modelFactory;
    const text =
      observations.join("\n") || "Sem observações das ferramentas de leitura.";
    trace.push({ type: "answer", content: text });
    return {
      text,
      trace,
      llmCalls: 0,
      promptTokens: 0,
    };
  };
}

export function createPlannerRole(
  modelFactory: () => ResilientChatModel,
): RoleFn {
  return async ({ brief, blackboard, input }) => {
    const output = await modelFactory().invoke([
      ["system", PLANNER_PROMPT],
      [
        "user",
        roleUserMessage("", brief, {
          ...blackboard,
          pedido: blackboard.pedido || input,
        }),
      ],
    ]);
    const text = textFromInvoke(output);
    return {
      text,
      trace: [{ type: "plan", content: text }],
      llmCalls: 1,
      promptTokens: promptTokensFromUsage(output),
    };
  };
}

export function createExecutorRole(
  tools: StructuredToolInterface[],
  modelFactory: () => ResilientChatModel,
): RoleFn {
  const filtered = selectExecutorTools(tools);
  const strategy = new ReactStrategy({
    modelFactory,
    tools: filtered,
    maxIterations: 2,
  });
  return async ({ brief, blackboard, input }) => {
    const result = await strategy.run(
      roleUserMessage(EXECUTOR_PROMPT, brief, {
        ...blackboard,
        pedido: blackboard.pedido || input,
      }),
    );
    return {
      text: result.answer,
      trace: result.trace,
      llmCalls: result.metrics.llmCalls,
      promptTokens: result.metrics.promptTokens ?? 0,
    };
  };
}
