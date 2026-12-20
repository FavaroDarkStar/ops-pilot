import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  InvalidMemoryFactError,
  MemoryNotFoundError,
  SecretMemoryFactError,
} from "../domain/errors.js";

import { dot, type EmbedFn } from "./embeddings.js";
import { SqliteMemoryStore } from "./memory-store.js";

function unit(values: number[]): Float32Array {
  const embedding = Float32Array.from(values);
  let norm = 0;
  for (const value of embedding) {
    norm += value * value;
  }
  norm = Math.sqrt(norm);
  if (norm === 0) {
    return embedding;
  }
  for (let index = 0; index < embedding.length; index += 1) {
    embedding[index] = (embedding[index] ?? 0) / norm;
  }
  return embedding;
}

function axisScore(score: number, residualAxis = 1): Float32Array {
  const clamped = Math.min(1, Math.max(-1, score));
  const values = [0, 0, 0, 0];
  values[0] = clamped;
  values[residualAxis] = Math.sqrt(Math.max(0, 1 - clamped * clamped));
  return unit(values);
}

function withDotAtMost(target: number): Float32Array {
  let score = target;
  let embedding = axisScore(score);
  const query = axisScore(1);
  while (dot(query, embedding) > target && score > 0) {
    score -= 1e-7;
    embedding = axisScore(score);
  }
  return embedding;
}

function mappedEmbed(vectors: Record<string, Float32Array>): EmbedFn {
  return async (text: string) => {
    const embedding = vectors[text];
    if (!embedding) {
      throw new Error(`missing fake embedding for: ${text}`);
    }
    return embedding;
  };
}

function countUserRows(store: SqliteMemoryStore, userId: string): number {
  const row = store.database
    .prepare("SELECT COUNT(*) AS n FROM memories WHERE user_id = ?")
    .get(userId) as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

test("remember then recall returns the stored fact", async () => {
  const embed = mappedEmbed({
    "checkout uses Stripe": axisScore(1),
    "payment processor": axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    const saved = await store.remember("ana", "checkout uses Stripe");
    assert.match(saved.id, /^mem-/);
    assert.equal(saved.userId, "ana");
    const hits = await store.recall("ana", "payment processor");
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.fact, "checkout uses Stripe");
    assert.equal(hits[0]?.id, saved.id);
    assert.ok((hits[0]?.score ?? 0) >= 0.3);
  } finally {
    store.close();
  }
});

test("recall stays isolated by userId", async () => {
  const embed = mappedEmbed({
    "fact A": axisScore(1),
    "fact B": axisScore(1),
    query: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    await store.remember("ana", "fact A");
    await store.remember("bia", "fact B");
    const hits = await store.recall("ana", "query");
    assert.deepEqual(
      hits.map((hit) => hit.fact),
      ["fact A"],
    );
    assert.equal(hits[0]?.userId, "ana");
  } finally {
    store.close();
  }
});

test("memories survive close and reopen of the same file", async () => {
  const directory = mkdtempSync(join(tmpdir(), "opspilot-mem-"));
  const path = join(directory, "memories.db");
  const embed = mappedEmbed({
    persistido: axisScore(1),
    consulta: axisScore(1),
  });
  try {
    const writer = new SqliteMemoryStore(path, embed);
    const saved = await writer.remember("ana", "persistido");
    writer.close();

    const reader = new SqliteMemoryStore(path, embed);
    try {
      const hits = await reader.recall("ana", "consulta");
      assert.equal(hits[0]?.id, saved.id);
      assert.equal(hits[0]?.fact, "persistido");
      assert.ok(hits[0]?.createdAt instanceof Date);
    } finally {
      reader.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("recall below minimum score returns []", async () => {
  const embed = mappedEmbed({
    fato: axisScore(0.2),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    await store.remember("ana", "fato");
    assert.deepEqual(await store.recall("ana", "consulta"), []);
  } finally {
    store.close();
  }
});

test("recall returns at most the top 3 hits by score", async () => {
  const embed = mappedEmbed({
    a: axisScore(0.95, 1),
    b: axisScore(0.85, 2),
    c: axisScore(0.75, 3),
    d: axisScore(0.65, 1),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    await store.remember("ana", "a");
    await store.remember("ana", "b");
    await store.remember("ana", "c");
    await store.remember("ana", "d");
    const hits = await store.recall("ana", "consulta");
    assert.deepEqual(
      hits.map((hit) => hit.fact),
      ["a", "b", "c"],
    );
  } finally {
    store.close();
  }
});

test("remember rejects empty fact", async () => {
  const store = new SqliteMemoryStore(":memory:", mappedEmbed({}));
  try {
    await assert.rejects(() => store.remember("ana", "   "), InvalidMemoryFactError);
  } finally {
    store.close();
  }
});

test("remember rejects a secret fact", async () => {
  const store = new SqliteMemoryStore(":memory:", mappedEmbed({}));
  try {
    await assert.rejects(
      () => store.remember("ana", "a senha do grafana e SuperSecreta123"),
      SecretMemoryFactError,
    );
  } finally {
    store.close();
  }
});

test("remember dedups scores strictly above 0.92", async () => {
  const embed = mappedEmbed({
    original: axisScore(1),
    quase: axisScore(0.93),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    const first = await store.remember("ana", "original");
    const second = await store.remember("ana", "quase");
    assert.equal(second.id, first.id);
    assert.equal(second.fact, "original");
    assert.equal(countUserRows(store, "ana"), 1);
  } finally {
    store.close();
  }
});

test("remember inserts when score is exactly 0.92", async () => {
  const embed = mappedEmbed({
    original: axisScore(1),
    limite: withDotAtMost(0.92),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    await store.remember("ana", "original");
    await store.remember("ana", "limite");
    assert.equal(countUserRows(store, "ana"), 2);
  } finally {
    store.close();
  }
});

test("recall keeps score 0.3 and drops scores below", async () => {
  const embed = mappedEmbed({
    limite: axisScore(0.3),
    baixo: axisScore(0.29),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    await store.remember("ana", "limite");
    await store.remember("bia", "baixo");
    const ana = await store.recall("ana", "consulta");
    assert.equal(ana.length, 1);
    assert.equal(ana[0]?.fact, "limite");
    const bia = await store.recall("bia", "consulta");
    assert.deepEqual(bia, []);
  } finally {
    store.close();
  }
});

test("forget removes the fact for that userId", async () => {
  const embed = mappedEmbed({
    fato: axisScore(1),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    const saved = await store.remember("ana", "fato");
    await store.forget("ana", saved.id);
    assert.deepEqual(await store.recall("ana", "consulta"), []);
  } finally {
    store.close();
  }
});

test("forget of unknown or foreign id throws and keeps the other user", async () => {
  const embed = mappedEmbed({
    fato: axisScore(1),
    consulta: axisScore(1),
  });
  const store = new SqliteMemoryStore(":memory:", embed);
  try {
    const saved = await store.remember("ana", "fato");
    await assert.rejects(
      () => store.forget("ana", "mem-missing"),
      MemoryNotFoundError,
    );
    await assert.rejects(
      () => store.forget("bia", saved.id),
      MemoryNotFoundError,
    );
    const hits = await store.recall("ana", "consulta");
    assert.equal(hits[0]?.id, saved.id);
  } finally {
    store.close();
  }
});

test("real MiniLM recall finds a fact without shared content words", async () => {
  const store = new SqliteMemoryStore(":memory:");
  try {
    const fact = "The checkout service charges cards through Stripe.";
    const query = "Which payment processor does the shop use?";
    await store.remember("ana", fact);
    const hits = await store.recall("ana", query);
    assert.ok(
      hits.some((hit) => hit.fact === fact),
      `expected semantic hit, got ${JSON.stringify(hits)}`,
    );
  } finally {
    store.close();
  }
});
