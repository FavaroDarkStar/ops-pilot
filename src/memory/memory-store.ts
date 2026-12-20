import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

import {
  InvalidMemoryFactError,
  MemoryNotFoundError,
  SecretMemoryFactError,
} from "../domain/errors.js";
import type { Memory, RecallHit } from "../domain/types.js";

import { dot, embed, type EmbedFn } from "./embeddings.js";
import { looksLikeSecret } from "./secrets.js";

export const RECALL_LIMIT = 3;
export const RECALL_MIN_SCORE = 0.3;
export const DEDUP_MIN_SCORE = 0.92;

export interface MemoryStore {
  remember(userId: string, fact: string): Promise<Memory>;
  recall(userId: string, query: string): Promise<RecallHit[]>;
  forget(userId: string, id: string): Promise<void>;
}

interface StoredMemory extends Memory {
  embedding: Float32Array;
}

interface MemoryRow {
  id: string;
  user_id: string;
  fact: string;
  embedding: Uint8Array;
  created_at: number;
}

const DDL = `
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  fact TEXT NOT NULL,
  embedding BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories (user_id);
`;

export function normalizeFact(fact: string): string {
  const trimmed = fact.trim();
  if (trimmed.length === 0) {
    throw new InvalidMemoryFactError();
  }
  if (looksLikeSecret(trimmed)) {
    throw new SecretMemoryFactError();
  }
  return trimmed;
}

export function isDuplicate(score: number): boolean {
  return score > DEDUP_MIN_SCORE;
}

export function rankRecall(hits: RecallHit[], limit = RECALL_LIMIT): RecallHit[] {
  return hits
    .filter((hit) => hit.score >= RECALL_MIN_SCORE)
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      const byTime = left.createdAt.getTime() - right.createdAt.getTime();
      if (byTime !== 0) {
        return byTime;
      }
      return left.id.localeCompare(right.id);
    })
    .slice(0, limit);
}

export function encodeEmbedding(embedding: Float32Array): Buffer {
  return Buffer.from(
    embedding.buffer,
    embedding.byteOffset,
    embedding.byteLength,
  );
}

export function decodeEmbedding(blob: Uint8Array): Float32Array {
  const copy = blob.buffer.slice(
    blob.byteOffset,
    blob.byteOffset + blob.byteLength,
  );
  return new Float32Array(copy);
}

function toMemory(row: StoredMemory): Memory {
  return {
    id: row.id,
    userId: row.userId,
    fact: row.fact,
    createdAt: row.createdAt,
  };
}

function newMemoryId(): string {
  return `mem-${Date.now()}-${randomBytes(2).toString("hex")}`;
}

export class SqliteMemoryStore implements MemoryStore {
  /** @internal */
  readonly database: DatabaseSync;

  private readonly embedFn: EmbedFn;
  private readonly insertMemory: StatementSync;
  private readonly selectByUser: StatementSync;
  private readonly deleteByUserAndId: StatementSync;

  constructor(
    path: string = process.env.OPSPILOT_DB ?? "./data/opspilot.db",
    embedFn: EmbedFn = embed,
  ) {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.embedFn = embedFn;
    this.database = new DatabaseSync(path);
    this.database.exec(DDL);
    this.insertMemory = this.database.prepare(
      "INSERT INTO memories (id, user_id, fact, embedding, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    this.selectByUser = this.database.prepare(
      "SELECT id, user_id, fact, embedding, created_at FROM memories WHERE user_id = ?",
    );
    this.deleteByUserAndId = this.database.prepare(
      "DELETE FROM memories WHERE id = ? AND user_id = ?",
    );
  }

  close(): void {
    this.database.close();
  }

  async remember(userId: string, fact: string): Promise<Memory> {
    const normalized = normalizeFact(fact);
    const embedding = await this.embedFn(normalized);
    const existing = this.loadUserMemories(userId);
    for (const row of existing) {
      if (isDuplicate(dot(embedding, row.embedding))) {
        return toMemory(row);
      }
    }

    const memory: StoredMemory = {
      id: newMemoryId(),
      userId,
      fact: normalized,
      embedding,
      createdAt: new Date(),
    };
    this.insertMemory.run(
      memory.id,
      memory.userId,
      memory.fact,
      encodeEmbedding(memory.embedding),
      memory.createdAt.getTime(),
    );
    return toMemory(memory);
  }

  async recall(userId: string, query: string): Promise<RecallHit[]> {
    const queryEmbedding = await this.embedFn(query);
    const scored = this.loadUserMemories(userId).map((row) => ({
      id: row.id,
      userId: row.userId,
      fact: row.fact,
      score: dot(queryEmbedding, row.embedding),
      createdAt: row.createdAt,
    }));
    return rankRecall(scored);
  }

  async forget(userId: string, id: string): Promise<void> {
    const result = this.deleteByUserAndId.run(id, userId);
    if (Number(result.changes) === 0) {
      throw new MemoryNotFoundError(userId, id);
    }
  }

  private loadUserMemories(userId: string): StoredMemory[] {
    const rows = this.selectByUser.all(userId) as unknown as MemoryRow[];
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      fact: row.fact,
      embedding: decodeEmbedding(row.embedding),
      createdAt: new Date(Number(row.created_at)),
    }));
  }
}
