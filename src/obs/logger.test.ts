import assert from "node:assert/strict";
import test from "node:test";

import { logEvent, setLogWriter } from "./logger.js";

test("logEvent writes exactly one JSON line with metadata fields", () => {
  const lines: string[] = [];
  setLogWriter((line) => {
    lines.push(line);
  });
  try {
    logEvent({
      ts: "2026-12-22T21:00:00.000Z",
      level: "info",
      event: "chat.trace",
      requestId: "req-1",
      type: "action",
      node: "react",
    });
    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.endsWith("\n"), true);
    assert.equal(lines[0]?.includes("\n\n"), false);
    const parsed = JSON.parse(lines[0] ?? "") as Record<string, unknown>;
    assert.equal(parsed.ts, "2026-12-22T21:00:00.000Z");
    assert.equal(parsed.level, "info");
    assert.equal(parsed.event, "chat.trace");
    assert.equal(parsed.requestId, "req-1");
    assert.equal(parsed.type, "action");
    assert.equal(parsed.node, "react");
  } finally {
    setLogWriter(null);
  }
});

test("logEvent omits payload and content fields", () => {
  const lines: string[] = [];
  setLogWriter((line) => {
    lines.push(line);
  });
  try {
    logEvent({
      ts: "2026-12-22T21:00:00.000Z",
      level: "info",
      event: "chat.trace",
      requestId: "req-2",
      type: "action",
      node: "react",
      content: "segredo do plantao",
      payload: { toolArgs: { token: "abc" } },
      toolArgs: { password: "x" },
      message: "liste alertas",
      answer: "ok",
    } as never);
    const line = lines[0] ?? "";
    assert.equal(line.includes("segredo do plantao"), false);
    assert.equal(line.includes("liste alertas"), false);
    assert.equal(line.includes("password"), false);
    assert.equal(line.includes("toolArgs"), false);
    assert.equal(line.includes("payload"), false);
    assert.equal(line.includes("content"), false);
    const parsed = JSON.parse(line) as Record<string, unknown>;
    assert.equal("content" in parsed, false);
    assert.equal("payload" in parsed, false);
    assert.equal("toolArgs" in parsed, false);
    assert.equal("message" in parsed, false);
    assert.equal("answer" in parsed, false);
  } finally {
    setLogWriter(null);
  }
});
