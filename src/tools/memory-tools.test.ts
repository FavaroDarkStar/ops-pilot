import assert from "node:assert/strict";
import test from "node:test";

import { FakeMemoryStore } from "../memory/fake-memory-store.js";
import { runWithMemoryTurn } from "../memory/turn-context.js";

import { createForgetTool } from "./forget.js";
import { createRememberTool } from "./remember.js";

test("remember and forget tools write only when the turn has userId", async () => {
  const store = new FakeMemoryStore();
  const remember = createRememberTool(store);
  const forget = createForgetTool(store);

  const refused = await remember.invoke({ fact: "gosta de cafe" });
  assert.match(String(refused), /userId/);
  assert.deepEqual(await store.recall("ana", "cafe"), []);

  const saved = await runWithMemoryTurn("ana", () =>
    remember.invoke({ fact: "gosta de cafe" }),
  );
  assert.match(String(saved), /gosta de cafe/);
  const hits = await store.recall("ana", "cafe");
  assert.equal(hits.length, 1);
  const memoryId = hits[0]?.id ?? "";

  const forgotten = await runWithMemoryTurn("ana", () =>
    forget.invoke({ id: memoryId }),
  );
  assert.match(String(forgotten), new RegExp(memoryId));
  assert.deepEqual(await store.recall("ana", "cafe"), []);
});

test("forget tool without userId does not delete", async () => {
  const store = new FakeMemoryStore();
  const saved = await store.remember("ana", "fato");
  const forget = createForgetTool(store);
  const refused = await forget.invoke({ id: saved.id });
  assert.match(String(refused), /userId/);
  const hits = await store.recall("ana", "fato");
  assert.equal(hits[0]?.id, saved.id);
});

test("remember tool refuses a secret fact and writes nothing", async () => {
  const store = new FakeMemoryStore();
  const remember = createRememberTool(store);
  const refused = await runWithMemoryTurn("ana", () =>
    remember.invoke({ fact: "a senha do grafana e SuperSecreta123" }),
  );
  assert.match(String(refused), /segredo|senha|secret/i);
  assert.deepEqual(await store.recall("ana", "grafana"), []);
});
