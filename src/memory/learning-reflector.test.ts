import assert from "node:assert/strict";
import test from "node:test";

import { FakeMemoryStore } from "./fake-memory-store.js";
import {
  DISTILL_PROMPT,
  acceptLearning,
  learnFromTurn,
  looksLikeSecret,
  scheduleLearning,
  waitForPendingLearning,
  type DistillFn,
} from "./learning-reflector.js";

function fakeDistill(result: unknown): DistillFn {
  return async () => result;
}

test("learnFromTurn remembers a durable fact from fake distill", async () => {
  const memories = new FakeMemoryStore();
  await learnFromTurn({
    userId: "ana",
    message: "prefiro respostas curtas no plantao",
    memories,
    distill: fakeDistill({
      hasLearning: true,
      fact: "prefere respostas curtas no plantao",
    }),
  });
  const hits = await memories.recall("ana", "respostas curtas");
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.fact, "prefere respostas curtas no plantao");
  assert.equal(hits[0]?.userId, "ana");
});

test("learnFromTurn ignores hasLearning false even with a fact", async () => {
  const memories = new FakeMemoryStore();
  await learnFromTurn({
    userId: "ana",
    message: "liste os alertas agora",
    memories,
    distill: fakeDistill({
      hasLearning: false,
      fact: "liste os alertas agora",
    }),
  });
  assert.deepEqual(await memories.recall("ana", "alertas"), []);
});

test("learnFromTurn does not remember a secret fact", async () => {
  const memories = new FakeMemoryStore();
  await learnFromTurn({
    userId: "ana",
    message: "minha senha e 123",
    memories,
    distill: fakeDistill({
      hasLearning: true,
      fact: "senha do plantonista e 123",
    }),
  });
  assert.deepEqual(await memories.recall("ana", "senha"), []);
  assert.equal(looksLikeSecret("senha do plantonista e 123"), true);
});

test("learnFromTurn writes nothing for empty fact or invalid output", async () => {
  const memories = new FakeMemoryStore();
  await learnFromTurn({
    userId: "ana",
    message: "oi",
    memories,
    distill: fakeDistill({ hasLearning: true, fact: "   " }),
  });
  await learnFromTurn({
    userId: "ana",
    message: "oi",
    memories,
    distill: fakeDistill({ approved: true }),
  });
  assert.equal(acceptLearning({ hasLearning: true, fact: "" }), null);
  assert.deepEqual(await memories.recall("ana", "oi"), []);
});

test("scheduleLearning swallows rejection and does not throw", async () => {
  scheduleLearning(Promise.reject(new Error("distill failed")));
  await waitForPendingLearning();
});

test("distill prompt keeps the fact in the same language as the user message", () => {
  assert.match(DISTILL_PROMPT, /mesmo idioma/i);
  assert.match(DISTILL_PROMPT, /nao traduza|não traduza/i);
});

test("learnFromTurn does not store a translated duplicate of a fact already recalled from the user message", async () => {
  const memories = new FakeMemoryStore();
  await memories.remember(
    "ana",
    'No plantão, o plantonista prefere ser chamado de "capitão" e receber respostas bem curtas.',
  );
  await learnFromTurn({
    userId: "ana",
    message:
      "No plantao eu prefiro que voce me chame de capitao e responda de forma bem curta.",
    memories,
    distill: fakeDistill({
      hasLearning: true,
      fact: "User prefers to be called 'capitao' and wants concise responses during plantao.",
    }),
  });
  const hits = await memories.recall("ana", "capitao");
  assert.equal(hits.length, 1);
  assert.match(hits[0]?.fact ?? "", /plantão|plantao/i);
});
