import type { ConversationSummary } from "../domain/types.js";

import type { ConversationSummaryStore } from "./summary-store.js";

export class MemoryConversationSummaryStore implements ConversationSummaryStore {
  private readonly summaries = new Map<string, ConversationSummary>();

  async get(conversationId: string): Promise<ConversationSummary | null> {
    const stored = this.summaries.get(conversationId);
    return stored === undefined ? null : { ...stored };
  }

  async upsert(summary: ConversationSummary): Promise<void> {
    this.summaries.set(summary.conversationId, { ...summary });
  }
}
