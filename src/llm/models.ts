import {
  Runnable,
  RunnableLambda,
  type RunnableConfig,
} from "@langchain/core/runnables";
import { ChatOpenAI } from "@langchain/openai";

import { ConfigError, ModelUnavailableError } from "../domain/errors.js";
import {
  bindModelIds,
  currentModelTurn,
  recordFallbackSuccess,
  recordPrimarySuccess,
} from "./turn-context.js";

export const RETRY_ATTEMPTS = 2;

export interface InvokableModel {
  invoke(input: unknown, options?: unknown): Promise<unknown>;
}

export interface StructuredChatModel extends InvokableModel {
  withStructuredOutput(
    schema: unknown,
    config?: unknown,
  ): InvokableModel;
  bindTools(tools: unknown, kwargs?: unknown): unknown;
}

export interface ResilientChatModel extends InvokableModel {
  _modelType(): string;
  withStructuredOutput(
    schema: unknown,
    config?: unknown,
  ): InvokableModel;
  bindTools(tools: unknown, kwargs?: unknown): unknown;
}

export interface ModelPair {
  primary: StructuredChatModel;
  fallback: StructuredChatModel;
  primaryId: string;
  fallbackId: string;
}

interface RetryRunnable extends InvokableModel {
  withRetry(fields?: { stopAfterAttempt?: number }): RetryRunnable;
  withFallbacks(fallbacks: RetryRunnable[] | InvokableModel[]): InvokableModel;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim() ?? "";
  if (!value) {
    throw new ConfigError(`${name} environment variable is required`);
  }
  return value;
}

export function baseModel(model: string): ChatOpenAI {
  const apiKey = requiredEnv("OPENROUTER_API_KEY");
  return new ChatOpenAI({
    model,
    apiKey,
    temperature: 0,
    maxRetries: 0,
    configuration: {
      baseURL: "https://openrouter.ai/api/v1",
    },
  });
}

function asRetryRunnable(model: InvokableModel): RetryRunnable {
  if (typeof (model as RetryRunnable).withRetry === "function") {
    return model as RetryRunnable;
  }
  return RunnableLambda.from((input: unknown, options?: unknown) =>
    model.invoke(input, options),
  ) as unknown as RetryRunnable;
}

function markPrimary(primaryId: string, runnable: InvokableModel): InvokableModel {
  return RunnableLambda.from(async (input: unknown, options?: unknown) => {
    const result = await runnable.invoke(input, options);
    recordPrimarySuccess(primaryId);
    return result;
  });
}

function markFallback(
  fallbackId: string,
  runnable: InvokableModel,
): InvokableModel {
  return RunnableLambda.from(async (input: unknown, options?: unknown) => {
    const result = await runnable.invoke(input, options);
    recordFallbackSuccess(fallbackId);
    return result;
  });
}

function chainModels(
  primary: InvokableModel,
  fallback: InvokableModel,
  ids: { primaryId: string; fallbackId: string },
): InvokableModel {
  const primaryRetry = asRetryRunnable(primary).withRetry({
    stopAfterAttempt: RETRY_ATTEMPTS,
  });
  const fallbackRetry = asRetryRunnable(fallback).withRetry({
    stopAfterAttempt: RETRY_ATTEMPTS,
  });
  const chained = asRetryRunnable(markPrimary(ids.primaryId, primaryRetry)).withFallbacks([
    markFallback(ids.fallbackId, fallbackRetry),
  ]);

  return {
    async invoke(input: unknown, options?: unknown) {
      try {
        return await chained.invoke(input, options);
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw error;
        }
        throw new ModelUnavailableError(
          error instanceof Error ? error.message : "Model unavailable",
        );
      }
    },
  };
}

class ResilientRunnable
  extends Runnable<unknown, unknown>
  implements ResilientChatModel
{
  lc_namespace = ["opspilot", "resilient_chat_model"];

  constructor(private readonly pair: ModelPair) {
    super();
  }

  _modelType(): string {
    return "chat_model";
  }

  override async invoke(
    input: unknown,
    options?: Partial<RunnableConfig>,
  ): Promise<unknown> {
    bindModelIds(this.pair.primaryId, this.pair.fallbackId);
    return chainModels(this.pair.primary, this.pair.fallback, {
      primaryId: this.pair.primaryId,
      fallbackId: this.pair.fallbackId,
    }).invoke(input, options);
  }

  withStructuredOutput(schema: unknown, config?: unknown): InvokableModel {
    bindModelIds(this.pair.primaryId, this.pair.fallbackId);
    return chainModels(
      this.pair.primary.withStructuredOutput(schema, config),
      this.pair.fallback.withStructuredOutput(schema, config),
      {
        primaryId: this.pair.primaryId,
        fallbackId: this.pair.fallbackId,
      },
    );
  }

  bindTools(tools: unknown, kwargs?: unknown): ResilientChatModel {
    bindModelIds(this.pair.primaryId, this.pair.fallbackId);
    const primaryBound = this.pair.primary.bindTools(
      tools,
      kwargs,
    ) as StructuredChatModel;
    const fallbackBound = this.pair.fallback.bindTools(
      tools,
      kwargs,
    ) as StructuredChatModel;
    return new ResilientRunnable({
      primary: primaryBound,
      fallback: fallbackBound,
      primaryId: this.pair.primaryId,
      fallbackId: this.pair.fallbackId,
    });
  }
}

export function createResilientModel(pair: ModelPair): ResilientChatModel {
  return new ResilientRunnable(pair);
}

export function createModel(pair?: ModelPair): ResilientChatModel {
  if (pair) {
    return createResilientModel(pair);
  }

  const primaryId = requiredEnv("OPENROUTER_MODEL");
  const fallbackId = requiredEnv("OPENROUTER_MODEL_FALLBACK");
  requiredEnv("OPENROUTER_API_KEY");

  return createResilientModel({
    primary: baseModel(primaryId) as unknown as StructuredChatModel,
    fallback: baseModel(fallbackId) as unknown as StructuredChatModel,
    primaryId,
    fallbackId,
  });
}

export function defaultModelUsed(): string {
  return (
    currentModelTurn()?.modelUsed ||
    process.env.OPENROUTER_MODEL?.trim() ||
    "primary"
  );
}

export type { Runnable };
