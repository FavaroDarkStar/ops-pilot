import { randomBytes } from "node:crypto";

import { ConversationNotFoundError } from "../domain/errors.js";
import type { ConversationMessage, MessageRole } from "../domain/types.js";

import type { ConversationStore } from "./conversation-store.js";

export class MemoryConversationStore implements ConversationStore {
  private readonly conversations = new Set<string>();
  private readonly messages = new Map<string, ConversationMessage[]>();

  async create(): Promise<string> {
    const id = `conv-${Date.now()}-${randomBytes(2).toString("hex")}`;
    this.conversations.add(id);
    this.messages.set(id, []);
    return id;
  }

  async append(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<void> {
    this.assertExists(conversationId);
    const list = this.messages.get(conversationId) ?? [];
    list.push({
      conversationId,
      role,
      content,
      createdAt: new Date(),
    });
    this.messages.set(conversationId, list);
  }

  async lastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]> {
    this.assertExists(conversationId);
    if (limit <= 0) {
      return [];
    }
    const list = this.messages.get(conversationId) ?? [];
    return list.slice(-limit).map((message) => ({ ...message }));
  }

  async listMessages(conversationId: string): Promise<ConversationMessage[]> {
    this.assertExists(conversationId);
    const list = this.messages.get(conversationId) ?? [];
    return list.map((message) => ({ ...message }));
  }

  private assertExists(conversationId: string): void {
    if (!this.conversations.has(conversationId)) {
      throw new ConversationNotFoundError(conversationId);
    }
  }
}
