import { MemoryNotFoundError } from "../domain/errors.js";
import type { Memory, RecallHit } from "../domain/types.js";

import { dot, type EmbedFn } from "./embeddings.js";
import {
  isDuplicate,
  normalizeFact,
  rankRecall,
  type MemoryStore,
} from "./memory-store.js";

interface StoredMemory extends Memory {
  embedding: Float32Array;
}

async function defaultFakeEmbed(_text: string): Promise<Float32Array> {
  return Float32Array.from([1, 0, 0, 0]);
}

export class FakeMemoryStore implements MemoryStore {
  private readonly embedFn: EmbedFn;
  private readonly rows: StoredMemory[] = [];
  private sequence = 0;

  constructor(embedFn: EmbedFn = defaultFakeEmbed) {
    this.embedFn = embedFn;
  }

  async remember(userId: string, fact: string): Promise<Memory> {
    const normalized = normalizeFact(fact);
    const embedding = await this.embedFn(normalized);
    for (const row of this.rows) {
      if (row.userId === userId && isDuplicate(dot(embedding, row.embedding))) {
        return {
          id: row.id,
          userId: row.userId,
          fact: row.fact,
          createdAt: row.createdAt,
        };
      }
    }

    this.sequence += 1;
    const memory: StoredMemory = {
      id: `mem-fake-${this.sequence}`,
      userId,
      fact: normalized,
      embedding,
      createdAt: new Date(),
    };
    this.rows.push(memory);
    return {
      id: memory.id,
      userId: memory.userId,
      fact: memory.fact,
      createdAt: memory.createdAt,
    };
  }

  async recall(userId: string, query: string): Promise<RecallHit[]> {
    const queryEmbedding = await this.embedFn(query);
    const scored = this.rows
      .filter((row) => row.userId === userId)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        fact: row.fact,
        score: dot(queryEmbedding, row.embedding),
        createdAt: row.createdAt,
      }));
    return rankRecall(scored);
  }

  async forget(userId: string, id: string): Promise<void> {
    const index = this.rows.findIndex(
      (row) => row.id === id && row.userId === userId,
    );
    if (index < 0) {
      throw new MemoryNotFoundError(userId, id);
    }
    this.rows.splice(index, 1);
  }
}
