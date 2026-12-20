import type { ConversationMessage, RecallHit } from "../domain/types.js";

export function composeStrategyInput(
  history: ConversationMessage[],
  message: string,
  hits: RecallHit[] = [],
): string {
  if (history.length === 0 && hits.length === 0) {
    return message;
  }

  const lines: string[] = [];
  if (hits.length > 0) {
    lines.push("Memórias relevantes:");
    for (const hit of hits) {
      lines.push(`- [${hit.id}] ${hit.fact}`);
    }
    lines.push("");
  }
  if (history.length > 0) {
    lines.push("Histórico da conversa:");
    for (const entry of history) {
      lines.push(`${entry.role}: ${entry.content}`);
    }
    lines.push("");
  }
  lines.push("Pedido atual:", message);
  return lines.join("\n");
}
