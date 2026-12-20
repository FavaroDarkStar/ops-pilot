import type { ConversationMessage } from "../domain/types.js";

export function composeStrategyInput(
  history: ConversationMessage[],
  message: string,
): string {
  if (history.length === 0) {
    return message;
  }

  const lines = history.map((entry) => `${entry.role}: ${entry.content}`);
  return [
    "Histórico da conversa:",
    ...lines,
    "",
    "Pedido atual:",
    message,
  ].join("\n");
}
