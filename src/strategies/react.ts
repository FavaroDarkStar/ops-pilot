import type { StructuredToolInterface } from "@langchain/core/tools";
import { GraphRecursionError } from "@langchain/langgraph";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { sumPromptTokens } from "../context/tokens.js";
import type { ReasoningStrategy, StrategyResult } from "../domain/types.js";
import {
  buildTraceFromMessages,
  countAiMessages,
  lastText,
} from "../trace/builder.js";

import { createModel, type ResilientChatModel } from "../llm/models.js";

interface ReactStrategyOptions {
  modelFactory?: () => ResilientChatModel;
  tools: StructuredToolInterface[];
  maxIterations: number;
}

export class ReactStrategy implements ReasoningStrategy {
  readonly name = "react";
  private readonly modelFactory: () => ResilientChatModel;
  private readonly tools: StructuredToolInterface[];
  private readonly maxIterations: number;

  constructor(options: ReactStrategyOptions) {
    this.modelFactory = options.modelFactory ?? createModel;
    this.tools = options.tools;
    this.maxIterations = options.maxIterations;
  }

  async run(input: string): Promise<StrategyResult> {
    const started = Date.now();
    const agent = createReactAgent({
      llm: this.modelFactory() as never,
      tools: this.tools,
    });

    try {
      const result = await agent.invoke(
        { messages: [{ role: "user", content: input }] },
        { recursionLimit: Math.max(3, this.maxIterations * 3) },
      );
      const messages = result.messages;
      return {
        answer: lastText(messages),
        trace: buildTraceFromMessages(messages),
        metrics: {
          llmCalls: countAiMessages(messages),
          latencyMs: Date.now() - started,
          promptTokens: sumPromptTokens(messages),
        },
      };
    } catch (error) {
      if (error instanceof GraphRecursionError) {
        const answer = `[Iteration limit reached after ${this.maxIterations} steps. Partial result unavailable.]`;
        return {
          answer,
          trace: [{ type: "answer", content: answer }],
          metrics: {
            llmCalls: 0,
            latencyMs: Date.now() - started,
            promptTokens: 0,
          },
        };
      }
      throw error;
    }
  }
}
