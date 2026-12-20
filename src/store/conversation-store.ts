import type { ConversationMessage, MessageRole } from "../domain/types.js";

export interface ConversationStore {
  create(): Promise<string>;
  append(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<void>;
  lastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]>;
  listMessages(conversationId: string): Promise<ConversationMessage[]>;
}
