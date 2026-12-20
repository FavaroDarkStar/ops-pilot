import type { ConversationMessage } from "../domain/types.js";

export const RECENT_WINDOW = 8;
export const PRUNE_BATCH = 8;
export const SUMMARY_TOKEN_TARGET = 150;

export interface HistoryWindowSelection {
  recent: ConversationMessage[];
  overflow: ConversationMessage[];
  batch: ConversationMessage[] | null;
  verbatim: ConversationMessage[];
}

export function selectHistoryWindow(
  messages: ConversationMessage[],
  coveredCount: number,
): HistoryWindowSelection {
  const total = messages.length;
  const recent =
    total <= RECENT_WINDOW ? messages.slice() : messages.slice(-RECENT_WINDOW);
  const recentStart = Math.max(0, total - RECENT_WINDOW);
  const safeCovered = Math.max(0, Math.min(coveredCount, recentStart));
  const uncovered = messages.slice(safeCovered, recentStart);

  if (uncovered.length >= PRUNE_BATCH) {
    const batch = uncovered.slice(0, PRUNE_BATCH);
    const overflow = uncovered.slice(PRUNE_BATCH);
    return {
      recent,
      overflow,
      batch,
      verbatim: [...overflow, ...recent],
    };
  }

  return {
    recent,
    overflow: uncovered,
    batch: null,
    verbatim: [...uncovered, ...recent],
  };
}
