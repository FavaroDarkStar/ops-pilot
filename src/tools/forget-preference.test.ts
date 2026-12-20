import assert from "node:assert/strict";
import test from "node:test";

import { FakeMemoryStore } from "../memory/fake-memory-store.js";
import { runWithMemoryTurn } from "../memory/turn-context.js";

import { createForgetPreferenceTool } from "./forget-preference.js";

test("forget_preference deletes the matching preference for that userId", async () => {
  const store = new FakeMemoryStore();
  await store.remember("ana", "prefere respostas curtas");
  const forgetPreference = createForgetPreferenceTool(store);

  const result = await runWithMemoryTurn("ana", () =>
    forgetPreference.invoke({ preference: "prefere respostas curtas" }),
  );
  assert.match(String(result), /esquecida/i);
  assert.deepEqual(await store.recall("ana", "prefere respostas curtas"), []);
});

test("forget_preference never deletes another userId memory", async () => {
  const store = new FakeMemoryStore();
  const bia = await store.remember("bia", "prefere respostas curtas");
  await store.remember("ana", "prefere respostas curtas");
  const forgetPreference = createForgetPreferenceTool(store);

  await runWithMemoryTurn("ana", () =>
    forgetPreference.invoke({ preference: "prefere respostas curtas" }),
  );

  const biaHits = await store.recall("bia", "prefere respostas curtas");
  assert.equal(biaHits[0]?.id, bia.id);
  assert.deepEqual(await store.recall("ana", "prefere respostas curtas"), []);
});

test("forget_preference without userId refuses and deletes nothing", async () => {
  const store = new FakeMemoryStore();
  const saved = await store.remember("ana", "prefere respostas curtas");
  const forgetPreference = createForgetPreferenceTool(store);

  const refused = await forgetPreference.invoke({
    preference: "prefere respostas curtas",
  });
  assert.match(String(refused), /userId/);
  const hits = await store.recall("ana", "prefere respostas curtas");
  assert.equal(hits[0]?.id, saved.id);
});

test("forget_preference rejects blank preference and reports missing hit", async () => {
  const store = new FakeMemoryStore(async () => Float32Array.from([0, 1, 0, 0]));
  await store.remember("ana", "fato distante");
  const forgetPreference = createForgetPreferenceTool(store);

  await assert.rejects(() =>
    runWithMemoryTurn("ana", () =>
      forgetPreference.invoke({ preference: "   " }),
    ),
  );

  const missingStore = new FakeMemoryStore(async (text) => {
    if (text.includes("consulta-sem-hit")) {
      return Float32Array.from([1, 0, 0, 0]);
    }
    return Float32Array.from([0, 1, 0, 0]);
  });
  await missingStore.remember("ana", "fato distante");
  const missingTool = createForgetPreferenceTool(missingStore);
  const missing = await runWithMemoryTurn("ana", () =>
    missingTool.invoke({ preference: "consulta-sem-hit" }),
  );
  assert.match(String(missing), /não encontrada/i);
  const leftover = await missingStore.recall("ana", "fato distante");
  assert.equal(leftover.length, 1);
});

test("forget_preference deletes only the highest scoring hit", async () => {
  const store = new FakeMemoryStore(async (text) => {
    if (text === "melhor") {
      return Float32Array.from([1, 0, 0, 0]);
    }
    if (text === "pior") {
      return Float32Array.from([0.8, 0.6, 0, 0]);
    }
    return Float32Array.from([1, 0, 0, 0]);
  });
  const best = await store.remember("ana", "melhor");
  const worse = await store.remember("ana", "pior");
  const forgetPreference = createForgetPreferenceTool(store);

  await runWithMemoryTurn("ana", () =>
    forgetPreference.invoke({ preference: "consulta" }),
  );

  const hits = await store.recall("ana", "consulta");
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.id, worse.id);
  assert.notEqual(hits[0]?.id, best.id);
});
