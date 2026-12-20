import { ChatTimeoutError } from "../domain/errors.js";
import type {
  ChatMetrics,
  ConversationMessage,
  ReasoningStrategy,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import type { ConversationStore } from "../store/conversation-store.js";

import { composeStrategyInput } from "./compose-input.js";

export const HISTORY_WINDOW = 12;

export interface ChatTurnInput {
  message: string;
  conversationId?: string;
  strategy: ReasoningStrategy;
  conversations: ConversationStore;
  timeoutMs: number;
}

export interface ChatTurnResult {
  conversationId: string;
  answer: string;
  trace: TraceEvent[];
  metrics: ChatMetrics;
}

async function runWithTimeout(
  run: () => Promise<StrategyResult>,
  timeoutMs: number,
): Promise<StrategyResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ChatTimeoutError(timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function runChat(input: ChatTurnInput): Promise<ChatTurnResult> {
  const conversationId =
    input.conversationId ?? (await input.conversations.create());

  const history: ConversationMessage[] = await input.conversations.lastMessages(
    conversationId,
    HISTORY_WINDOW,
  );
  const strategyInput = composeStrategyInput(history, input.message);
  const result = await runWithTimeout(
    () => input.strategy.run(strategyInput),
    input.timeoutMs,
  );

  await input.conversations.append(conversationId, "user", input.message);
  await input.conversations.append(conversationId, "assistant", result.answer);

  return {
    conversationId,
    answer: result.answer,
    trace: result.trace,
    metrics: {
      ...result.metrics,
      historyMessages: history.length,
    },
  };
}
