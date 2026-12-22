import assert from "node:assert/strict";
import test from "node:test";

import { AIMessage } from "@langchain/core/messages";
import { RunnableLambda } from "@langchain/core/runnables";
import { tool } from "@langchain/core/tools";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { z } from "zod";

import { ConfigError, ModelUnavailableError } from "../domain/errors.js";
import { assertLlmConfig } from "../index.js";
import {
  baseModel,
  createModel,
  createResilientModel,
  RETRY_ATTEMPTS,
  type StructuredChatModel,
} from "./models.js";
import { currentModelTurn, runWithModelTurn, setCurrentModelNode } from "./turn-context.js";

interface FakeChat extends StructuredChatModel {
  calls: number;
}

function fakeChat(options: {
  failTimes?: number;
  result?: unknown;
  onCall?: () => void;
}): FakeChat {
  let remainingFails = options.failTimes ?? 0;
  const chat: FakeChat = {
    calls: 0,
    async invoke() {
      chat.calls += 1;
      options.onCall?.();
      if (remainingFails > 0) {
        remainingFails -= 1;
        throw new Error("provider down");
      }
      return options.result ?? "ok";
    },
    withStructuredOutput() {
      return chat;
    },
    bindTools() {
      return chat;
    },
  };
  return chat;
}

function pair(primary: FakeChat, fallback: FakeChat) {
  return createResilientModel({
    primary,
    fallback,
    primaryId: "primary-model",
    fallbackId: "fallback-model",
  });
}

test("US1: primary retries once and fallback is unused", async () => {
  const primary = fakeChat({ failTimes: 1, result: "retried" });
  const fallback = fakeChat({ result: "backup" });
  const model = pair(primary, fallback);

  const answer = await model.invoke("oi");

  assert.equal(answer, "retried");
  assert.equal(primary.calls, 2);
  assert.equal(fallback.calls, 0);
});

test("US1: primary success on first call skips fallback", async () => {
  const primary = fakeChat({ result: "ok" });
  const fallback = fakeChat({ result: "backup" });
  const model = pair(primary, fallback);

  assert.equal(await model.invoke("oi"), "ok");
  assert.equal(primary.calls, 1);
  assert.equal(fallback.calls, 0);
});

test("US1: structured output and bindTools retry the primary first", async () => {
  const primary = fakeChat({ failTimes: 1, result: { parsed: true } });
  const fallback = fakeChat({ result: { parsed: false } });
  const model = pair(primary, fallback);

  const structured = await model.withStructuredOutput({}).invoke("oi");
  assert.deepEqual(structured, { parsed: true });
  assert.equal(fallback.calls, 0);

  const primaryTools = fakeChat({ failTimes: 1, result: "tools-ok" });
  const fallbackTools = fakeChat({ result: "tools-backup" });
  const bound = pair(primaryTools, fallbackTools).bindTools([]) as StructuredChatModel;
  assert.equal(await bound.invoke("oi"), "tools-ok");
  assert.equal(fallbackTools.calls, 0);
});

test("US1: retry attempts follow the factory constant", () => {
  assert.equal(RETRY_ATTEMPTS, 2);
});

test("US2: exhausted primary falls back to the reserve", async () => {
  const primary = fakeChat({ failTimes: 5, result: "primary" });
  const fallback = fakeChat({ result: "backup" });
  const model = pair(primary, fallback);

  assert.equal(await model.invoke("oi"), "backup");
  assert.equal(primary.calls, RETRY_ATTEMPTS);
  assert.equal(fallback.calls, 1);
});

test("US2: fallback list has a single reserve and reserve also retries", async () => {
  const primary = fakeChat({ failTimes: 5 });
  const fallback = fakeChat({ failTimes: 1, result: "backup-retry" });
  const model = pair(primary, fallback);

  assert.equal(await model.invoke("oi"), "backup-retry");
  assert.equal(fallback.calls, 2);
});

test("US2: structured output and bindTools use the reserve after primary exhaustion", async () => {
  const primary = fakeChat({ failTimes: 5, result: "primary" });
  const fallback = fakeChat({ result: "structured-backup" });
  const model = pair(primary, fallback);

  assert.equal(
    await model.withStructuredOutput({}).invoke("oi"),
    "structured-backup",
  );

  const primaryTools = fakeChat({ failTimes: 5 });
  const fallbackTools = fakeChat({ result: "tools-backup" });
  const bound = pair(primaryTools, fallbackTools).bindTools([]) as StructuredChatModel;
  assert.equal(await bound.invoke("oi"), "tools-backup");
});

test("US2: ALS records fallback and modelUsed on the answer path", async () => {
  const primary = fakeChat({ failTimes: 5 });
  const fallback = fakeChat({ result: "backup" });
  const model = pair(primary, fallback);

  await runWithModelTurn(async () => {
    setCurrentModelNode("react");
    await model.invoke("oi");
    const usage = currentModelTurn();
    assert.equal(usage?.fallbackUsed, true);
    assert.equal(usage?.fallbackNode, "react");
    assert.equal(usage?.modelUsed, "fallback-model");
  }, { primaryId: "primary-model", fallbackId: "fallback-model" });
});

test("US4: both models failing throws ModelUnavailableError", async () => {
  const primary = fakeChat({ failTimes: 5 });
  const fallback = fakeChat({ failTimes: 5 });
  const model = pair(primary, fallback);

  await assert.rejects(
    () => model.invoke("oi"),
    (error: unknown) =>
      error instanceof ModelUnavailableError && error.name === "ModelUnavailableError",
  );
});

test("US1: ChatOpenAI construction uses maxRetries 0", () => {
  const previous = {
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL,
  };
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.OPENROUTER_MODEL = "primary-model";
  try {
    const model = baseModel("primary-model") as unknown as {
      caller?: { maxRetries?: number };
      maxRetries?: number;
    };
    assert.equal(model.caller?.maxRetries ?? model.maxRetries, 0);
  } finally {
    if (previous.key === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = previous.key;
    }
    if (previous.model === undefined) {
      delete process.env.OPENROUTER_MODEL;
    } else {
      process.env.OPENROUTER_MODEL = previous.model;
    }
  }
});

test("US4: createModel requires OPENROUTER_MODEL_FALLBACK", () => {
  const previous = {
    key: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL,
    fallback: process.env.OPENROUTER_MODEL_FALLBACK,
  };
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.OPENROUTER_MODEL = "primary-model";
  delete process.env.OPENROUTER_MODEL_FALLBACK;
  try {
    assert.throws(() => createModel(), ConfigError);
  } finally {
    if (previous.key === undefined) {
      delete process.env.OPENROUTER_API_KEY;
    } else {
      process.env.OPENROUTER_API_KEY = previous.key;
    }
    if (previous.model === undefined) {
      delete process.env.OPENROUTER_MODEL;
    } else {
      process.env.OPENROUTER_MODEL = previous.model;
    }
    if (previous.fallback === undefined) {
      delete process.env.OPENROUTER_MODEL_FALLBACK;
    } else {
      process.env.OPENROUTER_MODEL_FALLBACK = previous.fallback;
    }
  }
});

test("runnables used as fakes expose withRetry", () => {
  const runnable = RunnableLambda.from(async () => "ok");
  assert.equal(typeof runnable.withRetry, "function");
});

test("createReactAgent binds tools on the resilient runnable", async () => {
  const primary = fakeChat({ result: new AIMessage("tools-ok") });
  const fallback = fakeChat({ result: new AIMessage("tools-backup") });
  const ping = tool(async () => "pong", {
    name: "ping",
    description: "responde pong",
    schema: z.object({}),
  });
  const agent = createReactAgent({
    llm: pair(primary, fallback) as never,
    tools: [ping],
  });

  const result = await agent.invoke({
    messages: [{ role: "user", content: "oi" }],
  });
  const last = result.messages.at(-1);

  assert.equal(String(last?.content ?? ""), "tools-ok");
  assert.equal(fallback.calls, 0);
  assert.ok(primary.calls >= 1);
});

test("US4: assertLlmConfig requires OPENROUTER_MODEL_FALLBACK", () => {
  const previous = process.env.OPENROUTER_MODEL_FALLBACK;
  process.env.OPENROUTER_API_KEY ??= "test-key";
  process.env.OPENROUTER_MODEL ??= "primary-model";
  delete process.env.OPENROUTER_MODEL_FALLBACK;
  try {
    assert.throws(() => assertLlmConfig(), ConfigError);
  } finally {
    if (previous === undefined) {
      delete process.env.OPENROUTER_MODEL_FALLBACK;
    } else {
      process.env.OPENROUTER_MODEL_FALLBACK = previous;
    }
  }
});
