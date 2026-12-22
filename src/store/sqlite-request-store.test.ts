import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { IncompleteTraceEventError } from "../domain/errors.js";
import type { ChatMetrics, RequestRecord, TraceEvent } from "../domain/types.js";

import { SqliteRequestStore } from "./sqlite-request-store.js";

const metrics: ChatMetrics = {
  llmCalls: 3,
  latencyMs: 21,
  historyMessages: 2,
  promptTokens: 80,
  modelUsed: "fallback-model",
  contextBreakdown: { currentMessage: 5, history: 9, memories: 1 },
};

function record(requestId: string): RequestRecord {
  return {
    requestId,
    conversationId: "conv-sql",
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
    reason: "consulta",
    override: true,
  },
  {
    type: "action",
    content: "list_alerts({})",
    node: "react",
    tool: "list_alerts",
    toolArgs: { status: "firing" },
  },
  { type: "answer", content: "dois alertas", node: "react" },
];

test("SqliteRequestStore :memory: persists metrics and trace payload with node", async () => {
  const store = new SqliteRequestStore(":memory:");
  try {
    await store.save(record("req-sql"), events);
    const found = await store.get("req-sql");
    assert.ok(found);
    assert.deepEqual(found?.metrics, metrics);
    assert.equal(found?.trace[0]?.node, "router");
    assert.equal(found?.trace[0]?.reason, "consulta");
    assert.equal(found?.trace[0]?.override, true);
    assert.equal(found?.trace[1]?.tool, "list_alerts");
    assert.deepEqual(found?.trace[1]?.toolArgs, { status: "firing" });
    assert.equal(found?.trace[2]?.content, "dois alertas");
    assert.equal(found?.status, 200);
  } finally {
    store.close();
  }
});

test("SqliteRequestStore reopens a temp file and still gets the saved request", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opspilot-requests-"));
  const path = join(dir, "obs.db");
  try {
    const first = new SqliteRequestStore(path);
    await first.save(record("req-file"), events);
    first.close();

    const second = new SqliteRequestStore(path);
    try {
      const found = await second.get("req-file");
      assert.ok(found);
      assert.equal(found?.requestId, "req-file");
      assert.equal(found?.trace.length, 3);
      assert.equal(found?.trace[0]?.type, "route");
    } finally {
      second.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SqliteRequestStore save throws IncompleteTraceEventError when node is missing", async () => {
  const store = new SqliteRequestStore(":memory:");
  try {
    await assert.rejects(
      () => store.save(record("req-bad"), [{ type: "answer", content: "ok" }]),
      IncompleteTraceEventError,
    );
    assert.equal(await store.get("req-bad"), null);
  } finally {
    store.close();
  }
});

test("SqliteRequestStore listSince includes the window bound and extracts route", async () => {
  const store = new SqliteRequestStore(":memory:");
  const bound = new Date("2026-12-21T21:00:00.000Z");
  try {
    await store.save({ ...record("in-bound"), createdAt: bound }, events);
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
  } finally {
    store.close();
  }
});
