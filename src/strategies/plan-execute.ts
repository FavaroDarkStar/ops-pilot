import { AIMessage } from "@langchain/core/messages";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { z } from "zod";

import { promptTokensFromUsage, sumPromptTokens } from "../context/tokens.js";
import type { ReasoningStrategy, StrategyResult, TraceEvent } from "../domain/types.js";
import { buildPlanExecuteTrace } from "../trace/builder.js";

import { createModel, type ResilientChatModel } from "../llm/models.js";
import { ModelUnavailableError } from "../domain/errors.js";

const MAX_STEPS = 8;

const PLANNER_PROMPT = [
  "Você é o planner operacional do OpsPilot.",
  `Produza no máximo ${MAX_STEPS} passos curtos, ordenados e executáveis com as ferramentas disponíveis.`,
  "Ferramentas: list_alerts, open_incident, resolve_incident.",
  "Não invente outras ferramentas.",
].join(" ");

const REPLANNED_PROMPT = [
  "Você é o replanner do OpsPilot.",
  "Decida estritamente: ajudar (revisar o plano restante), seguir (manter o plano) ou encerrar (responder o pedido).",
  "Se encerrar, preencha answer com a resposta completa ao pedido original.",
  "Se ajudar, preencha steps com o plano revisado.",
].join(" ");

const planSchema = z.object({
  steps: z
    .array(z.string())
    .describe("passos curtos, ordenados, executaveis com as ferramentas disponiveis"),
});

const replanSchema = z.object({
  decision: z.enum(["ajudar", "seguir", "encerrar"]),
  steps: z.array(z.string()).optional(),
  answer: z.string().optional(),
});

const PEState = Annotation.Root({
  input: Annotation<string>(),
  plan: Annotation<string[]>({
    reducer: (_state, update) => update,
    default: () => [],
  }),
  done: Annotation<[string, string][]>({
    reducer: (a, b) => a.concat(b),
    default: () => [],
  }),
  answer: Annotation<string>({
    reducer: (_state, update) => update,
    default: () => "",
  }),
  trace: Annotation<TraceEvent[]>({
    reducer: (a, b) => a.concat(b),
    default: () => [],
  }),
  llmCalls: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
  promptTokens: Annotation<number>({
    reducer: (_state, update) => update,
    default: () => 0,
  }),
});

function structuredOutputParts(raw: unknown): { parsed: unknown; promptTokens: number } {
  if (
    typeof raw === "object" &&
    raw !== null &&
    "parsed" in raw &&
    "raw" in raw
  ) {
    return {
      parsed: (raw as { parsed: unknown }).parsed,
      promptTokens: promptTokensFromUsage(raw),
    };
  }
  return { parsed: raw, promptTokens: promptTokensFromUsage(raw) };
}

function formatPlan(steps: string[]): string {
  return steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
}

function doneAsText(done: [string, string][]): string {
  if (done.length === 0) {
    return "none";
  }
  return done.map(([step, result], index) => `${index + 1}. ${step}\n   -> ${result}`).join("\n");
}

function lastAiText(messages: unknown[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message instanceof AIMessage && typeof message.content === "string" && message.content.trim()) {
      return message.content.trim();
    }
  }
  return "Passo executado sem resumo textual.";
}

function toolTrace(messages: unknown[]): TraceEvent[] {
  const events: TraceEvent[] = [];
  for (const message of messages) {
    if (message instanceof AIMessage && Array.isArray(message.tool_calls)) {
      for (const call of message.tool_calls) {
        events.push({
          type: "action",
          content: `${call.name}(${JSON.stringify(call.args ?? {})})`,
          tool: call.name,
          toolArgs: (call.args as Record<string, unknown>) ?? {},
        });
      }
    }
    if (
      typeof message === "object" &&
      message !== null &&
      (message.constructor as { name?: string }).name === "ToolMessage"
    ) {
      const content = String((message as { content: unknown }).content ?? "").trim();
      if (content) {
        events.push({ type: "observation", content });
      }
    }
  }
  return events;
}

interface PlanExecuteOptions {
  modelFactory?: () => ResilientChatModel;
  tools: StructuredToolInterface[];
  maxIterations: number;
  enableReplanner?: boolean;
}

export class PlanExecuteStrategy implements ReasoningStrategy {
  readonly name = "plan-and-execute";
  private readonly modelFactory: () => ResilientChatModel;
  private readonly tools: StructuredToolInterface[];
  private readonly maxIterations: number;
  private readonly enableReplanner: boolean;

  constructor(options: PlanExecuteOptions) {
    this.modelFactory = options.modelFactory ?? createModel;
    this.tools = options.tools;
    this.maxIterations = options.maxIterations;
    this.enableReplanner = options.enableReplanner ?? true;
  }

  async run(input: string): Promise<StrategyResult> {
    const startedAt = Date.now();
    const stepLimit = Math.min(MAX_STEPS, this.maxIterations);

    const planner = async (state: typeof PEState.State) => {
      const model = this.modelFactory().withStructuredOutput(planSchema, {
        includeRaw: true,
      });
      let steps: string[];
      let promptTokens = 0;
      try {
        const plan = structuredOutputParts(
          await model.invoke([
            ["system", PLANNER_PROMPT],
            ["user", state.input],
          ]),
        );
        promptTokens = plan.promptTokens;
        steps = planSchema
          .parse(plan.parsed)
          .steps.map((step) => step.trim())
          .filter(Boolean)
          .slice(0, stepLimit);
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw error;
        }
        steps = [`Execute o pedido com as tools disponíveis: ${state.input}`];
      }
      if (steps.length === 0) {
        steps = [`Execute o pedido com as tools disponíveis: ${state.input}`];
      }
      return {
        plan: steps,
        trace: [{ type: "plan" as const, content: formatPlan(steps) }],
        llmCalls: state.llmCalls + 1,
        promptTokens: state.promptTokens + promptTokens,
      };
    };

    const executor = async (state: typeof PEState.State) => {
      if (state.plan.length === 0 || state.done.length >= stepLimit) {
        return {};
      }
      const [currentStep, ...remaining] = state.plan;
      const agent = createReactAgent({
        llm: this.modelFactory() as never,
        tools: this.tools,
      });
      const result = await agent.invoke(
        {
          messages: [
            {
              role: "user",
              content: `Pedido original:\n${state.input}\n\nPasso a executar agora (use as tools):\n${currentStep}`,
            },
          ],
        },
        { recursionLimit: Math.max(3, stepLimit * 3) },
      );
      const stepResult = lastAiText(result.messages);
      const aiCalls = result.messages.filter((message) => message instanceof AIMessage).length;
      return {
        plan: remaining,
        done: [[currentStep, stepResult]] as [string, string][],
        trace: toolTrace(result.messages),
        llmCalls: state.llmCalls + aiCalls,
        promptTokens: state.promptTokens + sumPromptTokens(result.messages),
      };
    };

    const finishFromDone = (state: typeof PEState.State, prefix?: string): string => {
      if (state.done.length === 0) {
        return prefix ?? "Nenhum passo executado.";
      }
      const body = doneAsText(state.done);
      return prefix ? `${prefix}\n${body}` : `Execução concluída:\n${body}`;
    };

    const replanner = async (state: typeof PEState.State) => {
      if (state.done.length >= stepLimit) {
        const answer = finishFromDone(state, `Limite de ${stepLimit} passos atingido. Progresso:`);
        return { answer, trace: [{ type: "answer" as const, content: answer }] };
      }

      const model = this.modelFactory().withStructuredOutput(replanSchema, {
        includeRaw: true,
      });
      let decision: z.infer<typeof replanSchema>;
      let promptTokens = 0;
      try {
        const raw = structuredOutputParts(
          await model.invoke([
            ["system", REPLANNED_PROMPT],
            [
              "user",
              `Pedido: ${state.input}\nConcluídos (done):\n${doneAsText(state.done)}\nPlano restante:\n${formatPlan(state.plan) || "nenhum"}`,
            ],
          ]),
        );
        promptTokens = raw.promptTokens;
        decision = replanSchema.parse(raw.parsed);
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw error;
        }
        const answer = finishFromDone(state);
        return {
          answer,
          trace: [{ type: "answer" as const, content: answer }],
          llmCalls: state.llmCalls + 1,
          promptTokens: state.promptTokens + promptTokens,
        };
      }

      if (decision.decision === "encerrar") {
        const answer = decision.answer?.trim() || finishFromDone(state);
        return {
          answer,
          trace: [{ type: "answer" as const, content: answer }],
          llmCalls: state.llmCalls + 1,
          promptTokens: state.promptTokens + promptTokens,
        };
      }

      if (decision.decision === "ajudar") {
        const remainingBudget = stepLimit - state.done.length;
        const revised = (decision.steps ?? []).map((step) => step.trim()).filter(Boolean).slice(0, remainingBudget);
        if (revised.length === 0) {
          const answer = finishFromDone(state);
          return {
            answer,
            trace: [{ type: "answer" as const, content: answer }],
            llmCalls: state.llmCalls + 1,
            promptTokens: state.promptTokens + promptTokens,
          };
        }
        return {
          plan: revised,
          trace: [{ type: "critique" as const, content: formatPlan(revised) }],
          llmCalls: state.llmCalls + 1,
          promptTokens: state.promptTokens + promptTokens,
        };
      }

      if (state.plan.length === 0) {
        const answer = finishFromDone(state);
        return {
          answer,
          trace: [{ type: "answer" as const, content: answer }],
          llmCalls: state.llmCalls + 1,
          promptTokens: state.promptTokens + promptTokens,
        };
      }

      return {
        trace: [{ type: "critique" as const, content: "Seguir o plano restante." }],
        llmCalls: state.llmCalls + 1,
        promptTokens: state.promptTokens + promptTokens,
      };
    };

    const finishWithoutReplanner = async (state: typeof PEState.State) => {
      const answer = finishFromDone(state);
      return {
        answer,
        trace: [{ type: "answer" as const, content: answer }],
      };
    };

    const graph = this.enableReplanner
      ? new StateGraph(PEState)
          .addNode("planner", planner)
          .addNode("executor", executor)
          .addNode("replanner", replanner)
          .addEdge(START, "planner")
          .addEdge("planner", "executor")
          .addEdge("executor", "replanner")
          .addConditionalEdges("replanner", (state) => {
            if (state.answer) {
              return END;
            }
            if (state.done.length >= stepLimit) {
              return END;
            }
            return "executor";
          })
          .compile()
      : new StateGraph(PEState)
          .addNode("planner", planner)
          .addNode("executor", executor)
          .addNode("finish", finishWithoutReplanner)
          .addEdge(START, "planner")
          .addEdge("planner", "executor")
          .addConditionalEdges("executor", (state) => {
            if (state.plan.length === 0 || state.done.length >= stepLimit) {
              return "finish";
            }
            return "executor";
          })
          .addEdge("finish", END)
          .compile();

    const result = await graph.invoke(
      {
        input,
        plan: [],
        done: [],
        answer: "",
        trace: [],
        llmCalls: 0,
        promptTokens: 0,
      },
      { recursionLimit: Math.max(10, stepLimit * 5) },
    );

    const trace = buildPlanExecuteTrace(result.trace);
    const answer =
      result.answer ||
      trace.filter((event) => event.type === "answer").at(-1)?.content ||
      "No answer generated.";

    return {
      answer,
      trace,
      metrics: {
        llmCalls: result.llmCalls,
        latencyMs: Date.now() - startedAt,
        promptTokens: result.promptTokens,
      },
    };
  }
}
