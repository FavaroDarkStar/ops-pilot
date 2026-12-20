import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SqliteConversationSummaryStore } from "./sqlite-summary-store.js";

test("SqliteConversationSummaryStore upsert get and replace on :memory:", async () => {
  const store = new SqliteConversationSummaryStore(":memory:");
  try {
    await store.upsert({
      conversationId: "conv-a",
      summary: "primeiro resumo",
      coveredCount: 8,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    });
    const first = await store.get("conv-a");
    assert.equal(first?.summary, "primeiro resumo");
    assert.equal(first?.coveredCount, 8);

    await store.upsert({
      conversationId: "conv-a",
      summary: "resumo mesclado",
      coveredCount: 16,
      updatedAt: new Date("2026-12-20T01:00:00.000Z"),
    });
    const replaced = await store.get("conv-a");
    assert.equal(replaced?.summary, "resumo mesclado");
    assert.equal(replaced?.coveredCount, 16);
  } finally {
    store.close();
  }
});

test("get without a row returns null", async () => {
  const store = new SqliteConversationSummaryStore(":memory:");
  try {
    assert.equal(await store.get("conv-missing"), null);
  } finally {
    store.close();
  }
});

test("summary survives close and reopen of the same file", async () => {
  const directory = mkdtempSync(join(tmpdir(), "opspilot-summary-"));
  const path = join(directory, "summaries.db");
  try {
    const writer = new SqliteConversationSummaryStore(path);
    await writer.upsert({
      conversationId: "conv-persist",
      summary: "freeze ate dia 15",
      coveredCount: 8,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    });
    writer.close();

    const reader = new SqliteConversationSummaryStore(path);
    try {
      const stored = await reader.get("conv-persist");
      assert.equal(stored?.summary, "freeze ate dia 15");
      assert.equal(stored?.coveredCount, 8);
    } finally {
      reader.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("summaries stay isolated per conversation", async () => {
  const store = new SqliteConversationSummaryStore(":memory:");
  try {
    await store.upsert({
      conversationId: "conv-a",
      summary: "resumo A",
      coveredCount: 8,
      updatedAt: new Date(),
    });
    assert.equal((await store.get("conv-a"))?.summary, "resumo A");
    assert.equal(await store.get("conv-b"), null);
  } finally {
    store.close();
  }
});
