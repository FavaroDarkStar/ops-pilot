import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

import type { ConversationSummary } from "../domain/types.js";

import type { ConversationSummaryStore } from "./summary-store.js";

const DDL = `
CREATE TABLE IF NOT EXISTS conversation_summaries (
  conversation_id TEXT PRIMARY KEY,
  summary TEXT NOT NULL,
  covered_count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

interface SummaryRow {
  conversation_id: string;
  summary: string;
  covered_count: number;
  updated_at: number;
}

function toSummary(row: SummaryRow): ConversationSummary {
  return {
    conversationId: row.conversation_id,
    summary: row.summary,
    coveredCount: Number(row.covered_count),
    updatedAt: new Date(Number(row.updated_at)),
  };
}

export class SqliteConversationSummaryStore implements ConversationSummaryStore {
  /** @internal */
  readonly database: DatabaseSync;

  private readonly selectSummary: StatementSync;
  private readonly upsertSummary: StatementSync;

  constructor(path: string = process.env.OPSPILOT_DB ?? "./data/opspilot.db") {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.database = new DatabaseSync(path);
    this.database.exec(DDL);
    this.selectSummary = this.database.prepare(
      `SELECT conversation_id, summary, covered_count, updated_at
       FROM conversation_summaries
       WHERE conversation_id = ?`,
    );
    this.upsertSummary = this.database.prepare(
      `INSERT INTO conversation_summaries (conversation_id, summary, covered_count, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(conversation_id) DO UPDATE SET
         summary = excluded.summary,
         covered_count = excluded.covered_count,
         updated_at = excluded.updated_at`,
    );
  }

  close(): void {
    this.database.close();
  }

  async get(conversationId: string): Promise<ConversationSummary | null> {
    const row = this.selectSummary.get(conversationId) as unknown as
      | SummaryRow
      | undefined;
    return row === undefined ? null : toSummary(row);
  }

  async upsert(summary: ConversationSummary): Promise<void> {
    this.upsertSummary.run(
      summary.conversationId,
      summary.summary,
      summary.coveredCount,
      summary.updatedAt.getTime(),
    );
  }
}
