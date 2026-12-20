import assert from "node:assert/strict";
import test from "node:test";

import type { ConversationMessage } from "../domain/types.js";

import {
  PRUNE_BATCH,
  RECENT_WINDOW,
  SUMMARY_TOKEN_TARGET,
  selectHistoryWindow,
} from "./prune.js";

function messages(count: number): ConversationMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    conversationId: "conv-1",
    role: index % 2 === 0 ? "user" : "assistant",
    content: `m${index + 1}`,
    createdAt: new Date(index),
  }));
}

test("constants match the prune contract", () => {
  assert.equal(RECENT_WINDOW, 8);
  assert.equal(PRUNE_BATCH, 8);
  assert.equal(SUMMARY_TOKEN_TARGET, 150);
});

test("selectHistoryWindow keeps 0-8 messages in recent without a batch", () => {
  for (const count of [0, 1, 8]) {
    const window = selectHistoryWindow(messages(count), 0);
    assert.equal(window.recent.length, count);
    assert.equal(window.overflow.length, 0);
    assert.equal(window.batch, null);
    assert.deepEqual(
      window.verbatim.map((entry) => entry.content),
      messages(count).map((entry) => entry.content),
    );
  }
});

test("selectHistoryWindow keeps overflow of 1-7 without a batch", () => {
  const window = selectHistoryWindow(messages(14), 0);
  assert.equal(window.recent.length, 8);
  assert.equal(window.overflow.length, 6);
  assert.equal(window.batch, null);
  assert.equal(window.verbatim.length, 14);
  assert.equal(window.overflow[0]?.content, "m1");
  assert.equal(window.recent[0]?.content, "m7");
});

test("selectHistoryWindow emits the first batch of 8 at 16 messages", () => {
  const window = selectHistoryWindow(messages(16), 0);
  assert.equal(window.batch?.length, 8);
  assert.equal(window.batch?.[0]?.content, "m1");
  assert.equal(window.batch?.[7]?.content, "m8");
  assert.equal(window.overflow.length, 0);
  assert.equal(window.recent.length, 8);
  assert.equal(window.recent[0]?.content, "m9");
});

test("selectHistoryWindow after coveredCount 8 waits for the next batch", () => {
  const overflowWindow = selectHistoryWindow(messages(18), 8);
  assert.equal(overflowWindow.batch, null);
  assert.equal(overflowWindow.overflow.length, 2);
  assert.equal(overflowWindow.recent.length, 8);

  const nextBatch = selectHistoryWindow(messages(24), 8);
  assert.equal(nextBatch.batch?.length, 8);
  assert.equal(nextBatch.batch?.[0]?.content, "m9");
  assert.equal(nextBatch.recent[0]?.content, "m17");
});
