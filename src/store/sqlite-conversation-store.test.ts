import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ConversationNotFoundError } from "../domain/errors.js";

import { SqliteConversationStore } from "./sqlite-conversation-store.js";

test("create append lastMessages returns chronological window", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    const conversationId = await store.create();
    await store.append(conversationId, "user", "um");
    await store.append(conversationId, "assistant", "dois");
    await store.append(conversationId, "user", "tres");

    const lastTwo = await store.lastMessages(conversationId, 2);
    assert.deepEqual(
      lastTwo.map((message) => message.content),
      ["dois", "tres"],
    );
    assert.equal(lastTwo[0]?.role, "assistant");
    assert.equal(lastTwo[1]?.role, "user");
    assert.equal(lastTwo[0]?.conversationId, conversationId);
    assert.ok(lastTwo[0]?.createdAt instanceof Date);
  } finally {
    store.close();
  }
});

test("lastMessages on empty conversation returns []", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    const conversationId = await store.create();
    assert.deepEqual(await store.lastMessages(conversationId, 12), []);
  } finally {
    store.close();
  }
});

test("append and lastMessages on unknown id throw ConversationNotFoundError", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    await assert.rejects(
      () => store.append("conv-missing", "user", "oi"),
      ConversationNotFoundError,
    );
    await assert.rejects(
      () => store.lastMessages("conv-missing", 12),
      ConversationNotFoundError,
    );
  } finally {
    store.close();
  }
});

test("CHECK rejects role outside user|assistant", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    const conversationId = await store.create();
    assert.throws(() => {
      store.database
        .prepare(
          "INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)",
        )
        .run(conversationId, "system", "nao", Date.now());
    });
  } finally {
    store.close();
  }
});

test("listMessages returns chronological history and empty list", async () => {
  const store = new SqliteConversationStore(":memory:");
  try {
    const conversationId = await store.create();
    assert.deepEqual(await store.listMessages(conversationId), []);
    await store.append(conversationId, "user", "um");
    await store.append(conversationId, "assistant", "dois");
    const listed = await store.listMessages(conversationId);
    assert.deepEqual(
      listed.map((message) => message.content),
      ["um", "dois"],
    );
    await assert.rejects(
      () => store.listMessages("conv-missing"),
      ConversationNotFoundError,
    );
  } finally {
    store.close();
  }
});

test("history survives close and reopen of the same file", async () => {
  const directory = mkdtempSync(join(tmpdir(), "opspilot-conv-"));
  const path = join(directory, "conversations.db");
  try {
    const writer = new SqliteConversationStore(path);
    const conversationId = await writer.create();
    await writer.append(conversationId, "user", "persistido");
    await writer.append(conversationId, "assistant", "ok");
    writer.close();

    const reader = new SqliteConversationStore(path);
    try {
      const history = await reader.lastMessages(conversationId, 12);
      assert.deepEqual(
        history.map((message) => [message.role, message.content]),
        [
          ["user", "persistido"],
          ["assistant", "ok"],
        ],
      );
    } finally {
      reader.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
