import type { ConversationMessage, RecallHit } from "../domain/types.js";

export interface ContextSources {
  currentMessage: string;
  history: string;
  memories: string;
  input: string;
}

export function composeContextSources(
  history: ConversationMessage[],
  message: string,
  hits: RecallHit[] = [],
  summary: string | null = null,
): ContextSources {
  const summaryText = summary?.trim() ?? "";
  if (history.length === 0 && hits.length === 0 && summaryText.length === 0) {
    return {
      currentMessage: message,
      history: "",
      memories: "",
      input: message,
    };
  }

  const memories =
    hits.length === 0
      ? ""
      : [
          "Memórias relevantes:",
          ...hits.map((hit) => `- [${hit.id}] ${hit.fact}`),
        ].join("\n");
  const summaryBlock =
    summaryText.length === 0
      ? ""
      : ["Resumo da conversa:", summaryText].join("\n");
  const historyMessages =
    history.length === 0
      ? ""
      : [
          "Histórico da conversa:",
          ...history.map((entry) => `${entry.role}: ${entry.content}`),
        ].join("\n");
  const historyText = [summaryBlock, historyMessages]
    .filter((block) => block.length > 0)
    .join("\n\n");
  const currentMessage = ["Pedido atual:", message].join("\n");

  const lines: string[] = [];
  if (memories.length > 0) {
    lines.push(memories, "");
  }
  if (historyText.length > 0) {
    lines.push(historyText, "");
  }
  lines.push(currentMessage);

  return {
    currentMessage,
    history: historyText,
    memories,
    input: lines.join("\n"),
  };
}

export function composeStrategyInput(
  history: ConversationMessage[],
  message: string,
  hits: RecallHit[] = [],
  summary: string | null = null,
): string {
  return composeContextSources(history, message, hits, summary).input;
}
