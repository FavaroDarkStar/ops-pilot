import {
  buildContext,
  type AssembledPrompt,
} from "../context/context-builder.js";
import type { ConversationMessage, RecallHit } from "../domain/types.js";

export interface ContextSources {
  currentMessage: string;
  history: string;
  memories: string;
  input: string;
}

function toSources(assembled: AssembledPrompt): ContextSources {
  return {
    currentMessage: assembled.currentMessage,
    history: assembled.history,
    memories: assembled.memories,
    input: assembled.input,
  };
}

export function composeContextSources(
  history: ConversationMessage[],
  message: string,
  hits: RecallHit[] = [],
  summary: string | null = null,
): ContextSources {
  return toSources(
    buildContext({
      window: history,
      message,
      memories: hits,
      summary,
    }),
  );
}

export function composeStrategyInput(
  history: ConversationMessage[],
  message: string,
  hits: RecallHit[] = [],
  summary: string | null = null,
): string {
  return composeContextSources(history, message, hits, summary).input;
}
