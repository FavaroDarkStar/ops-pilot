import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

import { ConversationNotFoundError } from "../domain/errors.js";
import type { ConversationMessage, MessageRole } from "../domain/types.js";

import type { ConversationStore } from "./conversation-store.js";

const DDL = `
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
  ON messages (conversation_id, id);
`;

interface ConversationRow {
  id: string;
}

interface MessageRow {
  conversation_id: string;
  role: string;
  content: string;
  created_at: number;
}

function toMessage(row: MessageRow): ConversationMessage {
  return {
    conversationId: row.conversation_id,
    role: row.role as MessageRole,
    content: row.content,
    createdAt: new Date(Number(row.created_at)),
  };
}

export class SqliteConversationStore implements ConversationStore {
  /** @internal */
  readonly database: DatabaseSync;

  private readonly insertConversation: StatementSync;
  private readonly selectConversation: StatementSync;
  private readonly insertMessage: StatementSync;
  private readonly selectLastMessages: StatementSync;
  private readonly selectAllMessages: StatementSync;

  constructor(path: string = process.env.OPSPILOT_DB ?? "./data/opspilot.db") {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(DDL);

    this.insertConversation = this.database.prepare(
      "INSERT INTO conversations (id, created_at) VALUES (?, ?)",
    );
    this.selectConversation = this.database.prepare(
      "SELECT id FROM conversations WHERE id = ?",
    );
    this.insertMessage = this.database.prepare(
      "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
    );
    this.selectLastMessages = this.database.prepare(
      `SELECT conversation_id, role, content, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY id DESC
       LIMIT ?`,
    );
    this.selectAllMessages = this.database.prepare(
      `SELECT conversation_id, role, content, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY id ASC`,
    );
  }

  close(): void {
    this.database.close();
  }

  async create(): Promise<string> {
    const id = `conv-${Date.now()}-${randomBytes(2).toString("hex")}`;
    this.insertConversation.run(id, Date.now());
    return id;
  }

  async append(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<void> {
    this.assertExists(conversationId);
    this.insertMessage.run(conversationId, role, content, Date.now());
  }

  async lastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]> {
    this.assertExists(conversationId);
    if (limit <= 0) {
      return [];
    }
    const rows = this.selectLastMessages.all(
      conversationId,
      limit,
    ) as unknown as MessageRow[];
    return rows.map(toMessage).reverse();
  }

  async listMessages(conversationId: string): Promise<ConversationMessage[]> {
    this.assertExists(conversationId);
    const rows = this.selectAllMessages.all(
      conversationId,
    ) as unknown as MessageRow[];
    return rows.map(toMessage);
  }

  private assertExists(conversationId: string): void {
    const row = this.selectConversation.get(conversationId) as unknown as
      | ConversationRow
      | undefined;
    if (!row) {
      throw new ConversationNotFoundError(conversationId);
    }
  }
}
