import type { ConversationSummary } from "../domain/types.js";

export interface ConversationSummaryStore {
  get(conversationId: string): Promise<ConversationSummary | null>;
  upsert(summary: ConversationSummary): Promise<void>;
}
