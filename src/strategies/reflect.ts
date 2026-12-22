import { z } from "zod";

import { promptTokensFromUsage } from "../context/tokens.js";
import { ModelUnavailableError } from "../domain/errors.js";
import type {
  ReasoningStrategy,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import type { ResilientChatModel } from "../llm/models.js";

const CRITIQUE_PROMPT = [
  "Voce e um critico rigoroso de respostas de um agente de operacoes.",
  "Avalie APENAS contra as observacoes do trace e do pedido.",
  "Nao invente fatos que nao aparecam nas observacoes.",
  "Se a resposta estiver completa e fiel as observacoes, approved=true.",
  "Se faltar informacao exigida pelo pedido ou houver inconsistencia com as observacoes, approved=false e descreva o que corrigir de forma especifica e acionavel.",
].join(" ");

export const verdictSchema = z.object({
  approved: z.boolean(),
  feedback: z
    .string()
    .describe("se nao aprovado: o que corrigir, em especifico e acionavel"),
});

export const critiqueSchema = verdictSchema;

export type CritiqueResult = z.infer<typeof verdictSchema> & {
  promptTokens?: number;
};

export type CriticFn = (answer: string, trace: TraceEvent[]) => Promise<CritiqueResult>;

export interface ReflectionOpts {
  maxReflections?: number;
  critic?: CriticFn;
  modelFactory?: () => ResilientChatModel;
}

export function observationsOf(trace: TraceEvent[]): string {
  const observations = trace
    .filter((event) => event.type === "observation")
    .map((event) => event.content);
  return observations.length > 0 ? observations.join("\n") : "(nenhuma)";
}

export function enrichInputWithFeedback(
  originalInput: string,
  round: number,
  feedback: string,
): string {
  const feedbackBody = feedback.trim() === "" ? "(sem feedback adicional)" : feedback;
  return `[Critique - Round ${round}]:\n${feedbackBody}\n\nOriginal request:\n${originalInput}`;
}

function structuredCritiqueParts(raw: unknown): {
  parsed: unknown;
  promptTokens: number;
} {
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

async function critique(
  input: string,
  result: StrategyResult,
  modelFactory: () => ResilientChatModel,
): Promise<CritiqueResult> {
  const output = structuredCritiqueParts(
    await modelFactory()
      .withStructuredOutput(verdictSchema, { includeRaw: true })
      .invoke([
        ["system", CRITIQUE_PROMPT],
        [
          "user",
          `Pedido: ${input}\nObservacoes: ${observationsOf(result.trace)}\nResposta: ${result.answer}`,
        ],
      ]),
  );
  return {
    ...verdictSchema.parse(output.parsed),
    promptTokens: output.promptTokens,
  };
}

export function createLLMCritic(modelFactory: () => ResilientChatModel, originalInput: string): CriticFn {
  return async (answer, trace) => {
    try {
      const raw = await critique(originalInput, { answer, trace, metrics: { llmCalls: 0, latencyMs: 0 } }, modelFactory);
      return {
        ...verdictSchema.parse(raw),
        promptTokens: raw.promptTokens ?? 0,
      };
    } catch (error) {
      if (error instanceof ModelUnavailableError) {
        throw error;
      }
      return { approved: true, feedback: "" };
    }
  };
}

function resolveCritic(opts: ReflectionOpts, originalInput: string): CriticFn | undefined {
  if (opts.critic) {
    return opts.critic;
  }
  if (opts.modelFactory) {
    return createLLMCritic(opts.modelFactory, originalInput);
  }
  return undefined;
}

function critiqueEventContent(feedback: string): string {
  return feedback.trim() === "" ? "[Crítico aprovou sem feedback]" : feedback;
}

function promptTokensOf(metrics: StrategyResult["metrics"]): number {
  return metrics.promptTokens ?? 0;
}

export function withReflection(
  strategy: ReasoningStrategy,
  opts: ReflectionOpts = {},
): ReasoningStrategy {
  const maxReflections = opts.maxReflections ?? 2;

  return {
    name: `reflect:${strategy.name}`,
    async run(input: string): Promise<StrategyResult> {
      const startedAt = Date.now();
      let llmCalls = 0;
      let promptTokens = 0;
      const accumulatedTrace: TraceEvent[] = [];

      let currentResult = await strategy.run(input);
      llmCalls += currentResult.metrics.llmCalls;
      promptTokens += promptTokensOf(currentResult.metrics);
      accumulatedTrace.push(...currentResult.trace);

      const criticFn = maxReflections === 0 ? undefined : resolveCritic(opts, input);
      if (!criticFn) {
        return {
          answer: currentResult.answer,
          trace: accumulatedTrace,
          metrics: { llmCalls, latencyMs: Date.now() - startedAt, promptTokens },
        };
      }

      for (let round = 1; round <= maxReflections; round += 1) {
        const critiqueResult = await criticFn(currentResult.answer, currentResult.trace);
        llmCalls += 1;
        promptTokens += critiqueResult.promptTokens ?? 0;
        accumulatedTrace.push({
          type: "critique",
          content: critiqueEventContent(critiqueResult.feedback),
          round,
          approved: critiqueResult.approved,
          timestampMs: Date.now(),
        });

        if (critiqueResult.approved) {
          break;
        }

        currentResult = await strategy.run(
          enrichInputWithFeedback(input, round, critiqueResult.feedback),
        );
        llmCalls += currentResult.metrics.llmCalls;
        promptTokens += promptTokensOf(currentResult.metrics);
        accumulatedTrace.push(...currentResult.trace);
      }

      return {
        answer: currentResult.answer,
        trace: accumulatedTrace,
        metrics: { llmCalls, latencyMs: Date.now() - startedAt, promptTokens },
      };
    },
  };
}
