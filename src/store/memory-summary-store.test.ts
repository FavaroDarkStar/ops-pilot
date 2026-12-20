import assert from "node:assert/strict";
import test from "node:test";

import { MemoryConversationSummaryStore } from "./memory-summary-store.js";

test("MemoryConversationSummaryStore get upsert and isolation", async () => {
  const store = new MemoryConversationSummaryStore();
  assert.equal(await store.get("conv-a"), null);

  await store.upsert({
    conversationId: "conv-a",
    summary: "resumo A",
    coveredCount: 8,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  });
  await store.upsert({
    conversationId: "conv-b",
    summary: "resumo B",
    coveredCount: 8,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  });

  assert.equal((await store.get("conv-a"))?.summary, "resumo A");
  assert.equal((await store.get("conv-b"))?.summary, "resumo B");

  await store.upsert({
    conversationId: "conv-a",
    summary: "resumo A2",
    coveredCount: 16,
    updatedAt: new Date("2026-12-20T01:00:00.000Z"),
  });
  assert.equal((await store.get("conv-a"))?.summary, "resumo A2");
  assert.equal((await store.get("conv-a"))?.coveredCount, 16);
});
