import assert from "node:assert/strict";
import test from "node:test";

import { IncompleteTraceEventError } from "../domain/errors.js";
import type { ChatMetrics, RequestRecord, TraceEvent } from "../domain/types.js";

import { MemoryRequestStore } from "./memory-request-store.js";

const metrics: ChatMetrics = {
  llmCalls: 2,
  latencyMs: 15,
  historyMessages: 1,
  promptTokens: 40,
  modelUsed: "primary-model",
  contextBreakdown: { currentMessage: 4, history: 8, memories: 0 },
};

function record(requestId: string): RequestRecord {
  return {
    requestId,
    conversationId: "conv-1",
    status: 200,
    createdAt: new Date("2026-12-22T21:00:00.000Z"),
    metrics,
  };
}

const events: TraceEvent[] = [
  {
    type: "route",
    content: "react — teste",
    node: "router",
    route: "react",
    reason: "teste",
    override: false,
  },
  {
    type: "action",
    content: "list_alerts({})",
    node: "react",
    tool: "list_alerts",
    toolArgs: {},
  },
  { type: "answer", content: "ok", node: "react" },
];

test("MemoryRequestStore save then get returns metrics and ordered events", async () => {
  const store = new MemoryRequestStore();
  await store.save(record("req-1"), events);
  const found = await store.get("req-1");
  assert.ok(found);
  assert.equal(found?.requestId, "req-1");
  assert.deepEqual(found?.metrics, metrics);
  assert.deepEqual(
    found?.trace.map((event) => event.type),
    ["route", "action", "answer"],
  );
  assert.equal(found?.trace[1]?.tool, "list_alerts");
  assert.equal(await store.get("missing"), null);
});

test("MemoryRequestStore save throws IncompleteTraceEventError when node is missing", async () => {
  const store = new MemoryRequestStore();
  await assert.rejects(
    () =>
      store.save(record("req-2"), [{ type: "answer", content: "ok" }]),
    IncompleteTraceEventError,
  );
});

test("MemoryRequestStore listSince includes the window bound and extracts route", async () => {
  const store = new MemoryRequestStore();
  const bound = new Date("2026-12-21T21:00:00.000Z");
  await store.save(
    { ...record("in-bound"), createdAt: bound },
    events,
  );
  await store.save(
    {
      ...record("too-old"),
      createdAt: new Date("2026-12-21T20:59:59.999Z"),
    },
    events,
  );
  await store.save(
    {
      requestId: "no-route",
      conversationId: null,
      status: 400,
      createdAt: bound,
      metrics: null,
    },
    [],
  );
  const facts = await store.listSince(bound.getTime());
  assert.equal(facts.length, 2);
  const routed = facts.find((item) => item.route === "react");
  const unknown = facts.find((item) => item.route === null);
  assert.ok(routed);
  assert.equal(routed?.status, 200);
  assert.deepEqual(routed?.metrics, metrics);
  assert.ok(unknown);
  assert.equal(unknown?.status, 400);
  assert.equal(unknown?.metrics, null);
});
