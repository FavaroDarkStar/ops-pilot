import assert from "node:assert/strict";
import test from "node:test";

import { ConversationNotFoundError } from "../domain/errors.js";

import { MemoryConversationStore } from "./memory-conversation-store.js";

test("MemoryConversationStore create append lastMessages and not-found", async () => {
  const store = new MemoryConversationStore();
  const conversationId = await store.create();
  assert.deepEqual(await store.lastMessages(conversationId, 12), []);

  await store.append(conversationId, "user", "oi");
  await store.append(conversationId, "assistant", "ola");
  const history = await store.lastMessages(conversationId, 12);
  assert.deepEqual(
    history.map((message) => [message.role, message.content]),
    [
      ["user", "oi"],
      ["assistant", "ola"],
    ],
  );

  await assert.rejects(
    () => store.append("missing", "user", "x"),
    ConversationNotFoundError,
  );
  await assert.rejects(
    () => store.lastMessages("missing", 12),
    ConversationNotFoundError,
  );

  assert.deepEqual(
    (await store.listMessages(conversationId)).map((message) => message.content),
    ["oi", "ola"],
  );
  await assert.rejects(
    () => store.listMessages("missing"),
    ConversationNotFoundError,
  );
});
