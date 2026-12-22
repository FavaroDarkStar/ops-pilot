import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { createRegistry, resolveStrategy } from "../agents/index.js";
import type { ProductionGraph, RouterFn } from "../agents/production-graph.js";
import { ModelUnavailableError } from "../domain/errors.js";
import {
  createResilientModel,
  type StructuredChatModel,
} from "../llm/models.js";
import { setCurrentModelNode } from "../llm/turn-context.js";
import { buildContext } from "../context/context-builder.js";
import { estimateTokens } from "../context/tokens.js";
import type { SummarizeFn, SummarizeInput } from "../context/summarizer.js";
import type {
  Memory,
  ReasoningStrategy,
  RecallHit,
  StrategyResult,
} from "../domain/types.js";
import { FakeMemoryStore } from "../memory/fake-memory-store.js";
import {
  waitForPendingLearning,
  type DistillFn,
} from "../memory/learning-reflector.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { MemoryConversationStore } from "../store/memory-conversation-store.js";
import { MemoryConversationSummaryStore } from "../store/memory-summary-store.js";
import type { CriticFn } from "../strategies/reflect.js";

import { composeContextSources } from "./compose-input.js";
import { createApp, type ChatAppDeps } from "./server.js";

interface FakeStrategy extends ReasoningStrategy {
  calls: string[];
}

function fakeStrategy(options?: {
  name?: string;
  answer?: string;
  delayMs?: number;
  llmCalls?: number;
  promptTokens?: number;
  fail?: Error;
}): FakeStrategy {
  const calls: string[] = [];
  const name = options?.name ?? "react";
  return {
    name,
    calls,
    async run(input: string): Promise<StrategyResult> {
      calls.push(input);
      if (options?.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      }
      if (options?.fail) {
        throw options.fail;
      }
      const answer = options?.answer ?? `fake:${input}`;
      return {
        answer,
        trace: [
          { type: "observation", content: `obs:${input}` },
          { type: "answer", content: answer },
        ],
        metrics: {
          llmCalls: options?.llmCalls ?? 1,
          latencyMs: 5,
          ...(options?.promptTokens === undefined
            ? {}
            : { promptTokens: options.promptTokens }),
        },
      };
    },
  };
}

interface FakeSummarizer {
  calls: SummarizeInput[];
  summarize: SummarizeFn;
}

function fakeSummaryText(
  previousSummary: string | null,
  batch: SummarizeInput["batch"],
): string {
  const decision =
    batch.map((entry) => entry.content).find((content) => content.includes("freeze")) ??
    batch[0]?.content ??
    "lote";
  const prefix =
    previousSummary === null ? "" : `Mescla do resumo anterior. `;
  const body = `${prefix}Decisao: ${decision}. Fatos e pendencias do plantao. `;
  return `${body}${"contexto ".repeat(80)}`.slice(0, 600);
}

function fakeSummarizer(options?: {
  fail?: Error;
  empty?: boolean;
}): FakeSummarizer {
  const calls: SummarizeInput[] = [];
  return {
    calls,
    summarize: async (input) => {
      calls.push(input);
      if (options?.fail) {
        throw options.fail;
      }
      if (options?.empty) {
        return "   ";
      }
      return fakeSummaryText(input.previousSummary, input.batch);
    },
  };
}

async function seedMessages(
  conversations: MemoryConversationStore,
  conversationId: string,
  count: number,
  planted?: string,
): Promise<void> {
  for (let index = 1; index <= count; index += 1) {
    const role = index % 2 === 1 ? "user" : "assistant";
    const content =
      planted !== undefined && index === 1 ? planted : `m${index}`;
    await conversations.append(conversationId, role, content);
  }
}

type TestChatDeps = Omit<
  ChatAppDeps,
  "conversations" | "memories" | "summaries" | "summarize"
> & {
  conversations?: MemoryConversationStore;
  memories?: MemoryStore;
  summaries?: MemoryConversationSummaryStore;
  summarize?: SummarizeFn;
  router?: RouterFn;
};

const defaultTestRouter: RouterFn = async () => ({
  route: "react",
  reason: "teste",
});

async function withServer(
  deps: TestChatDeps,
  run: (
    baseUrl: string,
    conversations: MemoryConversationStore,
    memories: MemoryStore,
    summaries: MemoryConversationSummaryStore,
  ) => Promise<void>,
): Promise<void> {
  const conversations = deps.conversations ?? new MemoryConversationStore();
  const memories = deps.memories ?? new FakeMemoryStore();
  const summaries = deps.summaries ?? new MemoryConversationSummaryStore();
  const summarize = deps.summarize ?? fakeSummarizer().summarize;
  const router = deps.router ?? defaultTestRouter;
  const app = createApp({
    ...deps,
    conversations,
    memories,
    summaries,
    summarize,
    router,
  });
  const server = app.listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", () => resolve());
    server.once("error", reject);
  });
  const address = server.address() as AddressInfo;
  try {
    await run(
      `http://127.0.0.1:${address.port}`,
      conversations,
      memories,
      summaries,
    );
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function postChat(
  baseUrl: string,
  body: unknown,
  init?: { raw?: string; contentType?: string },
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}/chat`, {
    method: "POST",
    headers: { "content-type": init?.contentType ?? "application/json" },
    body: init?.raw ?? JSON.stringify(body),
  });
  const json = (await response.json()) as Record<string, unknown>;
  return { status: response.status, json };
}

function metricsOf(json: Record<string, unknown>): {
  llmCalls: number;
  latencyMs: number;
  historyMessages: number;
  promptTokens: number;
  modelUsed: string;
  contextBreakdown: {
    currentMessage: number;
    history: number;
    memories: number;
  };
} {
  return json.metrics as {
    llmCalls: number;
    latencyMs: number;
    historyMessages: number;
    promptTokens: number;
    modelUsed: string;
    contextBreakdown: {
      currentMessage: number;
      history: number;
      memories: number;
    };
  };
}

function fakeChatModel(options: {
  failTimes?: number;
  result?: unknown;
}): StructuredChatModel & { calls: number } {
  let remainingFails = options.failTimes ?? 0;
  const chat: StructuredChatModel & { calls: number } = {
    calls: 0,
    async invoke() {
      chat.calls += 1;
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

function resilientGraph(options: {
  primaryFailTimes?: number;
  fallbackFailTimes?: number;
  answer?: string;
  failTurn?: boolean;
}): ProductionGraph {
  const primary = fakeChatModel({
    failTimes: options.primaryFailTimes ?? 0,
    result: options.answer ?? "primary-answer",
  });
  const fallback = fakeChatModel({
    failTimes: options.fallbackFailTimes ?? 0,
    result: options.answer ?? "fallback-answer",
  });
  const model = createResilientModel({
    primary,
    fallback,
    primaryId: "primary-model",
    fallbackId: "fallback-model",
  });
  return {
    async run(input) {
      if (options.failTurn) {
        setCurrentModelNode("react");
        await model.invoke(input.message);
      } else {
        setCurrentModelNode("react");
        await model.invoke(input.message);
      }
      const usageAnswer =
        (options.primaryFailTimes ?? 0) >= 2
          ? (options.answer ?? "fallback-answer")
          : (options.answer ?? "primary-answer");
      return {
        answer: usageAnswer,
        trace: [
          {
            type: "route",
            content: "react — teste",
            node: "router",
            route: "react",
            reason: "teste",
            override: input.strategy !== undefined,
          },
          { type: "answer", content: usageAnswer, node: "react" },
        ],
        metrics: { llmCalls: 1, latencyMs: 1, promptTokens: 0 },
      };
    },
  };
}

test("US1: POST /chat happy path with fake react strategy", async () => {
  const react = fakeStrategy({ name: "react", answer: "alertas ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const started = Date.now();
    const { status, json } = await postChat(baseUrl, { message: "liste alertas ativos" });
    assert.equal(status, 200);
    assert.equal(json.answer, "alertas ok");
    assert.equal(typeof json.conversationId, "string");
    assert.ok(String(json.conversationId).length > 0);
    assert.ok(Array.isArray(json.trace));
    assert.equal(typeof metricsOf(json).llmCalls, "number");
    assert.equal(typeof metricsOf(json).latencyMs, "number");
    assert.equal(metricsOf(json).historyMessages, 0);
    assert.deepEqual(react.calls, ["liste alertas ativos"]);
    assert.ok(Date.now() - started < 5000);
  });
});

test("US1: explicit strategy plan-and-execute selects that registry entry", async () => {
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  await withServer(
    { registry: createRegistry({ react, "plan-and-execute": plan }) },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "abra incidente",
        strategy: "plan-and-execute",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "from-plan");
      assert.deepEqual(plan.calls, ["abra incidente"]);
      assert.deepEqual(react.calls, []);
    },
  );
});

test("US1: reflect true runs withReflection and adds critic cost", async () => {
  const react = fakeStrategy({ name: "react", answer: "base", llmCalls: 1 });
  const critic: CriticFn = async () => ({ approved: true, feedback: "ok" });
  await withServer(
    {
      registry: createRegistry({ react }),
      reflectionOpts: { critic },
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "status",
        reflect: true,
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "base");
      assert.equal(metricsOf(json).llmCalls, 3);
      const trace = json.trace as Array<{ type: string }>;
      assert.ok(trace.some((event) => event.type === "critique"));
    },
  );
});

test("US2: invalid body returns 400 with zod issues and does not run strategy", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const missing = await postChat(baseUrl, { mensagem: "campo errado" });
    assert.equal(missing.status, 400);
    assert.equal(missing.json.error, "validation_error");
    assert.ok(Array.isArray(missing.json.issues));

    const empty = await postChat(baseUrl, { message: "" });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error, "validation_error");

    const badReflect = await postChat(baseUrl, { message: "oi", reflect: "yes" });
    assert.equal(badReflect.status, 400);

    const invalidJson = await postChat(baseUrl, {}, { raw: "{nope" });
    assert.equal(invalidJson.status, 400);
    assert.equal(invalidJson.json.error, "validation_error");

    assert.deepEqual(react.calls, []);
  });
});

test("US2: unknown strategy returns 422 without running", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const unknown = await postChat(baseUrl, { message: "oi", strategy: "nope" });
    assert.equal(unknown.status, 422);
    assert.equal(unknown.json.error, "unknown_strategy");
    assert.equal(unknown.json.strategy, "nope");

    const reflectName = await postChat(baseUrl, {
      message: "oi",
      strategy: "reflect:react",
    });
    assert.equal(reflectName.status, 422);
    assert.equal(reflectName.json.strategy, "reflect:react");
    assert.deepEqual(react.calls, []);
  });
});

test("US2: omitted strategy uses the router and omitted reflect stays without reflection", async () => {
  const react = fakeStrategy({ answer: "default-react" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message: "oi" });
    assert.equal(status, 200);
    assert.equal(json.answer, "default-react");
    const trace = json.trace as Array<{ type: string }>;
    assert.equal(
      trace.some((event) => event.type === "critique"),
      false,
    );
    assert.deepEqual(react.calls, ["oi"]);
  });
});

test("US3: slow strategy beyond injected timeout returns 504", async () => {
  const slow = fakeStrategy({ delayMs: 120 });
  await withServer(
    { registry: createRegistry({ react: slow }), timeoutMs: 40 },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 504);
      assert.equal(json.error, "timeout");
      assert.match(String(json.message), /40ms/);
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
});

test("US3: fast fake returns 200 under timeout", async () => {
  const react = fakeStrategy({ answer: "rapido" });
  await withServer(
    { registry: createRegistry({ react }), timeoutMs: 500 },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 200);
      assert.equal(json.answer, "rapido");
    },
  );
});

test("US4: custom registry key outside production routes returns 422", async () => {
  const echo = fakeStrategy({ name: "echo", answer: "custom" });
  await withServer({ registry: createRegistry({ echo }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, {
      message: "ping",
      strategy: "echo",
    });
    assert.equal(status, 422);
    assert.equal(json.error, "unknown_strategy");
    assert.deepEqual(echo.calls, []);
  });
});

test("US4: resolveStrategy with reflect true returns reflect: name", () => {
  const react = fakeStrategy({ name: "react" });
  const registry = createRegistry({ react });
  const resolved = resolveStrategy(registry, "react", true, {
    critic: async () => ({ approved: true, feedback: "" }),
  });
  assert.equal(resolved.name, "reflect:react");
});

test("strategy runtime error maps to 500 without stack", async () => {
  const react = fakeStrategy({ fail: new Error("boom") });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message: "oi" });
    assert.equal(status, 500);
    assert.equal(json.error, "internal_error");
    assert.equal(json.message, "boom");
    assert.equal("stack" in json, false);
  });
});

test("008 US1: first turn creates conversation and persists user+assistant", async () => {
  const react = fakeStrategy({ answer: "primeiro" });
  const conversations = new MemoryConversationStore();
  await withServer(
    { registry: createRegistry({ react }), conversations },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "liste incidentes" });
      assert.equal(status, 200);
      const conversationId = String(json.conversationId);
      assert.match(conversationId, /^conv-/);
      assert.equal(metricsOf(json).historyMessages, 0);
      const stored = await conversations.lastMessages(conversationId, 12);
      assert.deepEqual(
        stored.map((message) => [message.role, message.content]),
        [
          ["user", "liste incidentes"],
          ["assistant", "primeiro"],
        ],
      );
    },
  );
});

test("008 US1: second turn reuses conversationId and injects history", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const first = await postChat(baseUrl, { message: "liste incidentes" });
    const conversationId = String(first.json.conversationId);
    const second = await postChat(baseUrl, {
      message: "e os criticos?",
      conversationId,
    });
    assert.equal(second.status, 200);
    assert.equal(second.json.conversationId, conversationId);
    assert.equal(metricsOf(second.json).historyMessages, 2);
    assert.equal(react.calls.length, 2);
    assert.match(react.calls[1] ?? "", /user: liste incidentes/);
    assert.match(react.calls[1] ?? "", /assistant: ok/);
    assert.match(react.calls[1] ?? "", /Pedido atual:\ne os criticos\?/);
  });
});

test("008 US1: conversations stay isolated", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const first = await postChat(baseUrl, { message: "conversa A" });
    const second = await postChat(baseUrl, { message: "conversa B" });
    const idA = String(first.json.conversationId);
    const idB = String(second.json.conversationId);
    assert.notEqual(idA, idB);

    await postChat(baseUrl, { message: "continua A", conversationId: idA });
    const continued = react.calls.at(-1) ?? "";
    assert.match(continued, /conversa A/);
    assert.equal(continued.includes("conversa B"), false);
  });
});

test("008 US1: unknown conversationId returns 404 without running strategy", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, {
      message: "oi",
      conversationId: "conv-missing",
    });
    assert.equal(status, 404);
    assert.equal(json.error, "conversation_not_found");
    assert.equal(json.conversationId, "conv-missing");
    assert.deepEqual(react.calls, []);
  });
});

test("008 US1: invalid conversationId returns 400 without running strategy", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const empty = await postChat(baseUrl, { message: "oi", conversationId: "" });
    assert.equal(empty.status, 400);
    const spaces = await postChat(baseUrl, { message: "oi", conversationId: "   " });
    assert.equal(spaces.status, 400);
    const wrongType = await postChat(baseUrl, { message: "oi", conversationId: 12 });
    assert.equal(wrongType.status, 400);
    assert.deepEqual(react.calls, []);
  });
});

test("008 US3: 14 stored messages keep overflow plus 8 recent verbatim", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  for (let index = 1; index <= 7; index += 1) {
    await conversations.append(conversationId, "user", `u${index}`);
    await conversations.append(conversationId, "assistant", `a${index}`);
  }

  await withServer(
    { registry: createRegistry({ react }), conversations },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "proximo",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).historyMessages, 14);
      const input = react.calls[0] ?? "";
      assert.match(input, /user: u1/);
      assert.match(input, /assistant: a7/);
      const stored = await conversations.listMessages(conversationId);
      assert.equal(stored.length, 16);
      assert.equal(stored[0]?.content, "u1");
    },
  );
});

test("008 US3: 1 to 8 stored messages are all injected in order", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  await conversations.append(conversationId, "user", "primeira");
  await conversations.append(conversationId, "assistant", "resposta");

  await withServer(
    { registry: createRegistry({ react }), conversations },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "segunda",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).historyMessages, 2);
      const input = react.calls[0] ?? "";
      const userAt = input.indexOf("user: primeira");
      const assistantAt = input.indexOf("assistant: resposta");
      assert.ok(userAt >= 0);
      assert.ok(assistantAt > userAt);
    },
  );
});

test("008 US4: timeout does not persist the failed turn", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const conversations = new MemoryConversationStore();
  await withServer(
    { registry: createRegistry({ react }), conversations },
    async (baseUrl) => {
      const first = await postChat(baseUrl, { message: "abre" });
      const conversationId = String(first.json.conversationId);
      const slow = fakeStrategy({ delayMs: 120 });
      await withServer(
        {
          registry: createRegistry({ react: slow }),
          conversations,
          timeoutMs: 40,
        },
        async (slowUrl) => {
          const timedOut = await postChat(slowUrl, {
            message: "nao grave",
            conversationId,
          });
          assert.equal(timedOut.status, 504);
        },
      );
      await new Promise((resolve) => setTimeout(resolve, 150));
      const stored = await conversations.lastMessages(conversationId, 12);
      assert.deepEqual(
        stored.map((message) => message.content),
        ["abre", "ok"],
      );
    },
  );
});

test("009 US1: POST /chat with userId injects recalled fact", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  const saved = await memories.remember("ana", "checkout cobra com Stripe");
  await withServer(
    { registry: createRegistry({ react }), memories },
    async (baseUrl) => {
      const { status } = await postChat(baseUrl, {
        message: "qual processador a loja usa?",
        userId: "ana",
      });
      assert.equal(status, 200);
      const input = react.calls[0] ?? "";
      assert.match(input, /Memórias relevantes:/);
      assert.match(input, new RegExp(`\\[${saved.id}\\] checkout cobra com Stripe`));
    },
  );
});

test("009 US1: POST /chat without userId does not inject memory", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  await memories.remember("ana", "checkout cobra com Stripe");
  await withServer(
    { registry: createRegistry({ react }), memories },
    async (baseUrl) => {
      const { status } = await postChat(baseUrl, {
        message: "qual processador a loja usa?",
      });
      assert.equal(status, 200);
      assert.deepEqual(react.calls, ["qual processador a loja usa?"]);
    },
  );
});

test("009 US1: invalid userId returns 400 without running strategy", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const empty = await postChat(baseUrl, { message: "oi", userId: "" });
    assert.equal(empty.status, 400);
    const spaces = await postChat(baseUrl, { message: "oi", userId: "   " });
    assert.equal(spaces.status, 400);
    const wrongType = await postChat(baseUrl, { message: "oi", userId: 12 });
    assert.equal(wrongType.status, 400);
    assert.deepEqual(react.calls, []);
  });
});

test("009 US1: userId with no facts still returns 200 without memory block", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status } = await postChat(baseUrl, {
      message: "liste alertas",
      userId: "ana",
    });
    assert.equal(status, 200);
    assert.deepEqual(react.calls, ["liste alertas"]);
  });
});

test("009 US1: history and recalled facts share the same prompt", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  const conversations = new MemoryConversationStore();
  await memories.remember("ana", "prefere cafe");
  const conversationId = await conversations.create();
  await conversations.append(conversationId, "user", "oi");
  await conversations.append(conversationId, "assistant", "ola");

  await withServer(
    { registry: createRegistry({ react }), memories, conversations },
    async (baseUrl) => {
      const { status } = await postChat(baseUrl, {
        message: "e agora?",
        conversationId,
        userId: "ana",
      });
      assert.equal(status, 200);
      const input = react.calls[0] ?? "";
      const memoryAt = input.indexOf("Memórias relevantes:");
      const historyAt = input.indexOf("Histórico da conversa:");
      assert.ok(memoryAt >= 0);
      assert.ok(historyAt > memoryAt);
      assert.match(input, /prefere cafe/);
      assert.match(input, /user: oi/);
    },
  );
});

test("008 US4: strategy error does not persist the failed turn", async () => {
  const ok = fakeStrategy({ answer: "ok" });
  const conversations = new MemoryConversationStore();
  await withServer(
    { registry: createRegistry({ react: ok }), conversations },
    async (baseUrl) => {
      const first = await postChat(baseUrl, { message: "abre" });
      const conversationId = String(first.json.conversationId);
      const failing = fakeStrategy({ fail: new Error("boom") });
      await withServer(
        { registry: createRegistry({ react: failing }), conversations },
        async (failUrl) => {
          const failed = await postChat(failUrl, {
            message: "nao grave",
            conversationId,
          });
          assert.equal(failed.status, 500);
        },
      );
      const stored = await conversations.lastMessages(conversationId, 12);
      assert.deepEqual(
        stored.map((message) => [message.role, message.content]),
        [
          ["user", "abre"],
          ["assistant", "ok"],
        ],
      );
    },
  );
});

test("010 US1: POST /chat with userId learns durable fact after the response", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  const distill: DistillFn = async (message) => {
    assert.equal(message, "prefiro respostas curtas no plantao");
    return { hasLearning: true, fact: "prefere respostas curtas no plantao" };
  };
  await withServer(
    { registry: createRegistry({ react }), memories, distill },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "prefiro respostas curtas no plantao",
        userId: "ana",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "ok");
      await waitForPendingLearning();
      const hits = await memories.recall("ana", "respostas curtas");
      assert.equal(hits[0]?.fact, "prefere respostas curtas no plantao");
    },
  );
});

test("010 US1: POST /chat without userId does not distill", async () => {
  const react = fakeStrategy({ answer: "ok" });
  let distilled = 0;
  const distill: DistillFn = async () => {
    distilled += 1;
    return { hasLearning: true, fact: "nao deveria gravar" };
  };
  await withServer(
    { registry: createRegistry({ react }), distill },
    async (baseUrl) => {
      const { status } = await postChat(baseUrl, {
        message: "prefiro respostas curtas no plantao",
      });
      assert.equal(status, 200);
      await waitForPendingLearning();
      assert.equal(distilled, 0);
    },
  );
});

test("010 US2: POST /chat returns 200 before delayed learning writes", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const distill: DistillFn = async () => {
    await gate;
    return { hasLearning: true, fact: "prefere respostas curtas no plantao" };
  };
  await withServer(
    { registry: createRegistry({ react }), memories, distill },
    async (baseUrl) => {
      const pending = postChat(baseUrl, {
        message: "prefiro respostas curtas no plantao",
        userId: "ana",
      });
      const { status } = await pending;
      assert.equal(status, 200);
      assert.deepEqual(await memories.recall("ana", "respostas curtas"), []);
      release?.();
      await waitForPendingLearning();
      const hits = await memories.recall("ana", "respostas curtas");
      assert.equal(hits[0]?.fact, "prefere respostas curtas no plantao");
    },
  );
});

test("010 US2: learning failure after 200 keeps answer and history", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const conversations = new MemoryConversationStore();
  const distill: DistillFn = async () => {
    throw new Error("distill failed");
  };
  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      distill,
    },
    async (baseUrl, conversationStore) => {
      const { status, json } = await postChat(baseUrl, {
        message: "prefiro respostas curtas no plantao",
        userId: "ana",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "ok");
      await waitForPendingLearning();
      const stored = await conversationStore.lastMessages(
        String(json.conversationId),
        12,
      );
      assert.deepEqual(
        stored.map((message) => message.content),
        ["prefiro respostas curtas no plantao", "ok"],
      );
    },
  );

  const inner = new FakeMemoryStore();
  const memories: MemoryStore = {
    remember: async () => {
      throw new Error("remember failed");
    },
    recall: (userId, query) => inner.recall(userId, query),
    forget: (userId, id) => inner.forget(userId, id),
  };
  await withServer(
    {
      registry: createRegistry({ react: fakeStrategy({ answer: "ok" }) }),
      memories,
      distill: async () => ({
        hasLearning: true,
        fact: "prefere respostas curtas no plantao",
      }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "outra preferencia",
        userId: "ana",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "ok");
      await waitForPendingLearning();
      assert.deepEqual(await inner.recall("ana", "preferencia"), []);
    },
  );
});

test("010 US2: strategy timeout or error does not schedule learning", async () => {
  let distilled = 0;
  const distill: DistillFn = async () => {
    distilled += 1;
    return { hasLearning: true, fact: "nao deveria gravar" };
  };
  const slow = fakeStrategy({ delayMs: 80, answer: "tarde" });
  await withServer(
    {
      registry: createRegistry({ react: slow }),
      timeoutMs: 20,
      distill,
    },
    async (baseUrl) => {
      const timedOut = await postChat(baseUrl, {
        message: "prefiro respostas curtas",
        userId: "ana",
      });
      assert.equal(timedOut.status, 504);
      await waitForPendingLearning();
      assert.equal(distilled, 0);
    },
  );

  const failing = fakeStrategy({ fail: new Error("boom") });
  await withServer(
    { registry: createRegistry({ react: failing }), distill },
    async (baseUrl) => {
      const failed = await postChat(baseUrl, {
        message: "prefiro respostas curtas",
        userId: "ana",
      });
      assert.equal(failed.status, 500);
      await waitForPendingLearning();
      assert.equal(distilled, 0);
    },
  );
});

test("011 US1: POST /chat returns fake strategy promptTokens distinct from chars/4", async () => {
  const message = "liste alertas ativos";
  const react = fakeStrategy({ answer: "ok", promptTokens: 42 });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message });
    assert.equal(status, 200);
    assert.equal(metricsOf(json).promptTokens, 42);
    assert.notEqual(metricsOf(json).promptTokens, estimateTokens(message));
  });
});

test("011 US1: POST /chat without usage reports promptTokens 0 and keeps prior metrics", async () => {
  const react = fakeStrategy({ answer: "ok", llmCalls: 2 });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message: "oi" });
    assert.equal(status, 200);
    assert.equal(metricsOf(json).promptTokens, 0);
    assert.equal(metricsOf(json).llmCalls, 3);
    assert.equal(typeof metricsOf(json).latencyMs, "number");
    assert.equal(metricsOf(json).historyMessages, 0);
  });
});

test("011 US1: error responses do not include context metrics", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const invalid = await postChat(baseUrl, { message: "" });
    assert.equal(invalid.status, 400);
    assert.equal("metrics" in invalid.json, false);

    const missing = await postChat(baseUrl, {
      message: "oi",
      conversationId: "conv-missing",
    });
    assert.equal(missing.status, 404);
    assert.equal("metrics" in missing.json, false);
  });

  const slow = fakeStrategy({ delayMs: 80 });
  await withServer(
    { registry: createRegistry({ react: slow }), timeoutMs: 20 },
    async (baseUrl) => {
      const timedOut = await postChat(baseUrl, { message: "oi" });
      assert.equal(timedOut.status, 504);
      assert.equal("metrics" in timedOut.json, false);
    },
  );

  const failing = fakeStrategy({ fail: new Error("boom") });
  await withServer({ registry: createRegistry({ react: failing }) }, async (baseUrl) => {
    const failed = await postChat(baseUrl, { message: "oi" });
    assert.equal(failed.status, 500);
    assert.equal("metrics" in failed.json, false);
  });
});

test("011 US2: first turn breakdown estimates only the current message", async () => {
  const message = "liste alertas ativos";
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message });
    assert.equal(status, 200);
    assert.deepEqual(metricsOf(json).contextBreakdown, {
      currentMessage: estimateTokens(message),
      history: 0,
      memories: 0,
    });
  });
});

test("011 US2: second turn breakdown estimates injected history", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const first = await postChat(baseUrl, { message: "liste incidentes" });
    const conversationId = String(first.json.conversationId);
    const second = await postChat(baseUrl, {
      message: "e os criticos?",
      conversationId,
    });
    assert.equal(second.status, 200);
    const sources = composeContextSources(
      [
        {
          conversationId,
          role: "user",
          content: "liste incidentes",
          createdAt: new Date(),
        },
        {
          conversationId,
          role: "assistant",
          content: "ok",
          createdAt: new Date(),
        },
      ],
      "e os criticos?",
    );
    assert.ok(metricsOf(second.json).contextBreakdown.history > 0);
    assert.equal(
      metricsOf(second.json).contextBreakdown.history,
      estimateTokens(sources.history),
    );
    assert.equal(
      metricsOf(second.json).contextBreakdown.currentMessage,
      estimateTokens(sources.currentMessage),
    );
  });
});

test("011 US2: recalled memory increases memories breakdown", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  const saved = await memories.remember("ana", "checkout cobra com Stripe");
  await withServer(
    { registry: createRegistry({ react }), memories },
    async (baseUrl) => {
      const message = "qual processador a loja usa?";
      const { status, json } = await postChat(baseUrl, {
        message,
        userId: "ana",
      });
      assert.equal(status, 200);
      const sources = composeContextSources([], message, [
        {
          id: saved.id,
          userId: "ana",
          fact: saved.fact,
          score: 1,
          createdAt: saved.createdAt,
        },
      ]);
      assert.ok(metricsOf(json).contextBreakdown.memories > 0);
      assert.equal(
        metricsOf(json).contextBreakdown.memories,
        estimateTokens(sources.memories),
      );
    },
  );
});

test("011 US2: turn without userId keeps memories breakdown at 0", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const memories = new FakeMemoryStore();
  await memories.remember("ana", "checkout cobra com Stripe");
  await withServer(
    { registry: createRegistry({ react }), memories },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "qual processador a loja usa?",
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).contextBreakdown.memories, 0);
    },
  );
});

test("011 US2: history window estimates overflow plus 8 recent messages", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  for (let index = 1; index <= 7; index += 1) {
    await conversations.append(conversationId, "user", `u${index}`);
    await conversations.append(conversationId, "assistant", `a${index}`);
  }

  await withServer(
    { registry: createRegistry({ react }), conversations },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "proximo",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).historyMessages, 14);
      const stored = await conversations.listMessages(conversationId);
      const sources = composeContextSources(stored.slice(0, 14), "proximo");
      assert.equal(sources.history.includes("u1"), true);
      assert.equal(
        metricsOf(json).contextBreakdown.history,
        estimateTokens(sources.history),
      );
    },
  );
});

test("012 US1: at most 8 stored messages stay verbatim without summarizing", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summarizer = fakeSummarizer();
  const conversationId = await conversations.create();
  await seedMessages(conversations, conversationId, 8);

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summarize: summarizer.summarize,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "proximo",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).historyMessages, 8);
      assert.equal(summarizer.calls.length, 0);
      const input = react.calls[0] ?? "";
      assert.match(input, /user: m1/);
      assert.match(input, /assistant: m8/);
      assert.equal(input.includes("Resumo da conversa:"), false);
      const trace = json.trace as Array<{ type: string }>;
      assert.equal(
        trace.some((event) => event.type === "summarize"),
        false,
      );
    },
  );
});

test("012 US1: 16 stored messages summarize the first batch into context", async () => {
  const react = fakeStrategy({ answer: "turno", promptTokens: 11 });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const summarizer = fakeSummarizer();
  const conversationId = await conversations.create();
  await seedMessages(
    conversations,
    conversationId,
    16,
    "decisao: o freeze de deploys termina dia 15",
  );

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
      summarize: summarizer.summarize,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "reabra o contexto",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal(summarizer.calls.length, 1);
      assert.equal(summarizer.calls[0]?.previousSummary, null);
      assert.equal(summarizer.calls[0]?.batch.length, 8);
      const stored = await summaries.get(conversationId);
      assert.ok(stored);
      assert.equal(stored?.coveredCount, 8);
      assert.match(stored?.summary ?? "", /freeze de deploys termina dia 15/);
      assert.equal(estimateTokens(stored?.summary ?? "") <= 150, true);
      const input = react.calls[0] ?? "";
      assert.match(input, /Resumo da conversa:/);
      assert.match(input, /freeze de deploys termina dia 15/);
      assert.equal(input.includes("user: m9"), true);
      assert.equal(input.includes("assistant: m16"), true);
      assert.equal(input.includes("user: decisao: o freeze de deploys termina dia 15"), false);
      assert.equal(metricsOf(json).historyMessages, 8);
      assert.equal(metricsOf(json).promptTokens, 11);
      const sources = composeContextSources(
        (await conversations.listMessages(conversationId)).slice(8, 16),
        "reabra o contexto",
        [],
        stored?.summary ?? null,
      );
      assert.equal(
        metricsOf(json).contextBreakdown.history,
        estimateTokens(sources.history),
      );
      const remaining = await conversations.listMessages(conversationId);
      assert.equal(remaining.length, 18);
      assert.equal(
        remaining[0]?.content,
        "decisao: o freeze de deploys termina dia 15",
      );
    },
  );
});

test("012 US2: overflow after a summary does not resummarize", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const summarizer = fakeSummarizer();
  const conversationId = await conversations.create();
  await seedMessages(conversations, conversationId, 16);

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
      summarize: summarizer.summarize,
    },
    async (baseUrl) => {
      const first = await postChat(baseUrl, {
        message: "fecha lote",
        conversationId,
      });
      assert.equal(first.status, 200);
      const persisted = await summaries.get(conversationId);
      assert.equal(summarizer.calls.length, 1);

      for (const message of ["t2", "t3", "t4"]) {
        const next = await postChat(baseUrl, { message, conversationId });
        assert.equal(next.status, 200);
        const trace = next.json.trace as Array<{ type: string }>;
        assert.equal(
          trace.some((event) => event.type === "summarize"),
          false,
        );
      }

      assert.equal(summarizer.calls.length, 1);
      assert.equal((await summaries.get(conversationId))?.summary, persisted?.summary);
      const lastInput = react.calls.at(-1) ?? "";
      assert.match(lastInput, /Resumo da conversa:/);
    },
  );
});

test("012 US2: next batch of 8 merges previous summary and emits summarize", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const summarizer = fakeSummarizer();
  const conversationId = await conversations.create();
  await seedMessages(
    conversations,
    conversationId,
    16,
    "decisao: o freeze de deploys termina dia 15",
  );

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
      summarize: summarizer.summarize,
    },
    async (baseUrl) => {
      const first = await postChat(baseUrl, {
        message: "fecha lote",
        conversationId,
      });
      assert.equal(first.status, 200);
      const firstTrace = first.json.trace as Array<{ type: string; content: string }>;
      assert.equal(firstTrace[0]?.type, "summarize");
      const previous = (await summaries.get(conversationId))?.summary ?? "";

      const current = await conversations.listMessages(conversationId);
      const missing = 24 - current.length;
      for (let index = 0; index < missing; index += 1) {
        await conversations.append(
          conversationId,
          index % 2 === 0 ? "user" : "assistant",
          `extra${index + 1}`,
        );
      }

      const second = await postChat(baseUrl, {
        message: "proximo lote",
        conversationId,
      });
      assert.equal(second.status, 200);
      assert.equal(summarizer.calls.length, 2);
      assert.equal(summarizer.calls[1]?.previousSummary, previous);
      assert.equal(summarizer.calls[1]?.batch.length, 8);
      const merged = await summaries.get(conversationId);
      assert.equal(merged?.coveredCount, 16);
      assert.notEqual(merged?.summary, previous);
      assert.match(merged?.summary ?? "", /Mescla do resumo anterior/);
      const secondTrace = second.json.trace as Array<{ type: string }>;
      assert.equal(secondTrace[0]?.type, "summarize");
    },
  );
});

test("012 US2: summarizer failure keeps previous summary and still returns 200", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const conversationId = await conversations.create();
  await summaries.upsert({
    conversationId,
    summary: "resumo anterior do freeze",
    coveredCount: 8,
    updatedAt: new Date(),
  });
  await seedMessages(conversations, conversationId, 24);

  const failing = fakeSummarizer({ fail: new Error("summarizer down") });
  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
      summarize: failing.summarize,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "segue",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal((await summaries.get(conversationId))?.summary, "resumo anterior do freeze");
      assert.equal((await summaries.get(conversationId))?.coveredCount, 8);
      const trace = json.trace as Array<{ type: string }>;
      assert.equal(
        trace.some((event) => event.type === "summarize"),
        false,
      );
      const input = react.calls[0] ?? "";
      assert.match(input, /resumo anterior do freeze/);
      assert.match(input, /user: m9/);
    },
  );

  const empty = fakeSummarizer({ empty: true });
  await withServer(
    {
      registry: createRegistry({ react: fakeStrategy({ answer: "ok" }) }),
      conversations,
      summaries,
      summarize: empty.summarize,
    },
    async (baseUrl) => {
      const { status } = await postChat(baseUrl, {
        message: "ainda segue",
        conversationId,
      });
      assert.equal(status, 200);
      assert.equal((await summaries.get(conversationId))?.coveredCount, 8);
    },
  );
});

test("012 US2: timeout on a batch-eligible turn does not advance coveredCount", async () => {
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const summarizer = fakeSummarizer();
  const conversationId = await conversations.create();
  await seedMessages(conversations, conversationId, 16);
  const slow = fakeStrategy({ delayMs: 120 });

  await withServer(
    {
      registry: createRegistry({ react: slow }),
      conversations,
      summaries,
      summarize: summarizer.summarize,
      timeoutMs: 40,
    },
    async (baseUrl) => {
      const timedOut = await postChat(baseUrl, {
        message: "nao grave",
        conversationId,
      });
      assert.equal(timedOut.status, 504);
      assert.equal(await summaries.get(conversationId), null);
      assert.equal((await conversations.listMessages(conversationId)).length, 16);
    },
  );
});

test("012 US2: invalid conversation does not call the summarizer", async () => {
  const react = fakeStrategy();
  const summarizer = fakeSummarizer();
  await withServer(
    { registry: createRegistry({ react }), summarize: summarizer.summarize },
    async (baseUrl) => {
      const missing = await postChat(baseUrl, {
        message: "oi",
        conversationId: "conv-missing",
      });
      assert.equal(missing.status, 404);
      const invalid = await postChat(baseUrl, {
        message: "oi",
        conversationId: "",
      });
      assert.equal(invalid.status, 400);
      const unknown = await postChat(baseUrl, {
        message: "oi",
        strategy: "nope",
      });
      assert.equal(unknown.status, 422);
      assert.equal(summarizer.calls.length, 0);
      assert.deepEqual(react.calls, []);
    },
  );
});

test("012 US3: summaries stay isolated across conversations", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const summarizer = fakeSummarizer();
  const firstId = await conversations.create();
  const secondId = await conversations.create();
  await seedMessages(
    conversations,
    firstId,
    16,
    "decisao: o freeze de deploys termina dia 15",
  );
  await seedMessages(conversations, secondId, 4);

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
      summarize: summarizer.summarize,
    },
    async (baseUrl) => {
      await postChat(baseUrl, {
        message: "resume A",
        conversationId: firstId,
      });
      const second = await postChat(baseUrl, {
        message: "continua B",
        conversationId: secondId,
      });
      assert.equal(second.status, 200);
      assert.ok(await summaries.get(firstId));
      assert.equal(await summaries.get(secondId), null);
      const input = react.calls.at(-1) ?? "";
      assert.equal(input.includes("freeze de deploys termina dia 15"), false);
    },
  );
});

async function withBudgetEnv(
  values: Record<string, string | undefined>,
  run: () => Promise<void>,
): Promise<void> {
  const previous = {
    CONTEXT_BUDGET_SUMMARY: process.env.CONTEXT_BUDGET_SUMMARY,
    CONTEXT_BUDGET_WINDOW: process.env.CONTEXT_BUDGET_WINDOW,
    CONTEXT_BUDGET_MEMORIES: process.env.CONTEXT_BUDGET_MEMORIES,
  };
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test("013 US1: react and plan-and-execute receive the same buildContext input", async () => {
  const conversations = new MemoryConversationStore();
  const reactId = await conversations.create();
  const planId = await conversations.create();
  await conversations.append(reactId, "user", "oi");
  await conversations.append(reactId, "assistant", "ola");
  await conversations.append(planId, "user", "oi");
  await conversations.append(planId, "assistant", "ola");

  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  await withServer(
    {
      registry: createRegistry({ react, "plan-and-execute": plan }),
      conversations,
    },
    async (baseUrl) => {
      const first = await postChat(baseUrl, {
        message: "e agora?",
        conversationId: reactId,
        strategy: "react",
      });
      const second = await postChat(baseUrl, {
        message: "e agora?",
        conversationId: planId,
        strategy: "plan-and-execute",
      });
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      const expected = buildContext({
        window: [
          {
            conversationId: reactId,
            role: "user",
            content: "oi",
            createdAt: new Date(),
          },
          {
            conversationId: reactId,
            role: "assistant",
            content: "ola",
            createdAt: new Date(),
          },
        ],
        message: "e agora?",
      }).input;
      assert.equal(react.calls[0], expected);
      assert.equal(plan.calls[0], expected);
    },
  );
});

test("013 US3: low CONTEXT_BUDGET_WINDOW drops oldest messages and updates metrics", async () => {
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  await conversations.append(conversationId, "user", `antiga-${"a".repeat(80)}`);
  await conversations.append(conversationId, "assistant", `meio-${"b".repeat(80)}`);
  await conversations.append(conversationId, "user", "recente");
  const stored = await conversations.listMessages(conversationId);

  await withBudgetEnv({ CONTEXT_BUDGET_WINDOW: "20" }, async () => {
    const react = fakeStrategy({ answer: "ok" });
    await withServer(
      { registry: createRegistry({ react }), conversations },
      async (baseUrl) => {
        const { status, json } = await postChat(baseUrl, {
          message: "proximo",
          conversationId,
        });
        assert.equal(status, 200);
        const input = react.calls[0] ?? "";
        assert.equal(input.includes("antiga-"), false);
        assert.equal(input.includes("recente"), true);
        assert.ok(metricsOf(json).historyMessages < 3);
        const assembled = buildContext({
          window: stored,
          message: "proximo",
        });
        assert.equal(
          metricsOf(json).historyMessages,
          assembled.historyMessages,
        );
        assert.equal(
          metricsOf(json).contextBreakdown.history,
          estimateTokens(assembled.history),
        );
      },
    );
  });
});

test("013 US3: low CONTEXT_BUDGET_MEMORIES drops lowest score and updates breakdown", async () => {
  const hits: RecallHit[] = [
    {
      id: "high",
      userId: "ana",
      fact: "fato-alto",
      score: 0.95,
      createdAt: new Date("2026-12-20T00:00:02.000Z"),
    },
    {
      id: "low",
      userId: "ana",
      fact: `fato-baixo-${"z".repeat(80)}`,
      score: 0.31,
      createdAt: new Date("2026-12-20T00:00:01.000Z"),
    },
  ];
  const memories: MemoryStore = {
    async remember(): Promise<Memory> {
      throw new Error("unused");
    },
    async recall(): Promise<RecallHit[]> {
      return hits;
    },
    async forget(): Promise<void> {},
  };

  await withBudgetEnv({ CONTEXT_BUDGET_MEMORIES: "12" }, async () => {
    const react = fakeStrategy({ answer: "ok" });
    await withServer(
      { registry: createRegistry({ react }), memories },
      async (baseUrl) => {
        const { status, json } = await postChat(baseUrl, {
          message: "qual fato vale?",
          userId: "ana",
        });
        assert.equal(status, 200);
        const input = react.calls[0] ?? "";
        assert.equal(input.includes("fato-alto"), true);
        assert.equal(input.includes("fato-baixo-"), false);
        const assembled = buildContext({
          memories: hits,
          message: "qual fato vale?",
        });
        assert.equal(
          metricsOf(json).contextBreakdown.memories,
          estimateTokens(assembled.memories),
        );
      },
    );
  });
});

test("013 US4: first turn still estimates only the raw current message", async () => {
  const message = "liste alertas ativos";
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message });
    assert.equal(status, 200);
    assert.equal(metricsOf(json).contextBreakdown.currentMessage, estimateTokens(message));
    assert.deepEqual(react.calls, [message]);
  });
});

test("013 US4: 400 / 404 / 422 do not run the strategy", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const invalid = await postChat(baseUrl, { message: "" });
    const missing = await postChat(baseUrl, {
      message: "oi",
      conversationId: "conv-missing",
    });
    const unknown = await postChat(baseUrl, {
      message: "oi",
      strategy: "nope",
    });
    assert.equal(invalid.status, 400);
    assert.equal(missing.status, 404);
    assert.equal(unknown.status, 422);
    assert.deepEqual(react.calls, []);
  });
});

test("014 US1: POST /chat with only message returns 200 from the production graph", async () => {
  const react = fakeStrategy({ name: "react", answer: "via-grafo" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message: "liste alertas ativos" });
    assert.equal(status, 200);
    assert.equal(json.answer, "via-grafo");
    assert.ok(Array.isArray(json.trace));
    assert.equal(typeof metricsOf(json).llmCalls, "number");
    assert.deepEqual(react.calls, ["liste alertas ativos"]);
  });
});

test("014 US2: POST /chat trace has one route event and node on every event", async () => {
  const react = fakeStrategy({ name: "react", answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, { message: "oi" });
    assert.equal(status, 200);
    const trace = json.trace as Array<{
      type: string;
      node?: string;
      route?: string;
      reason?: string;
    }>;
    const routeEvents = trace.filter((event) => event.type === "route");
    assert.equal(routeEvents.length, 1);
    assert.equal(routeEvents[0]?.node, "router");
    assert.equal(routeEvents[0]?.route, "react");
    assert.equal(routeEvents[0]?.reason, "teste");
    assert.equal(trace.every((event) => typeof event.node === "string"), true);
  });
});

test("014 US2: summarize event is stamped with node context", async () => {
  const react = fakeStrategy({ answer: "turno" });
  const conversations = new MemoryConversationStore();
  const summaries = new MemoryConversationSummaryStore();
  const conversationId = await conversations.create();
  await seedMessages(conversations, conversationId, 16, "decisao: freeze");
  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summaries,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "continue",
        conversationId,
      });
      assert.equal(status, 200);
      const trace = json.trace as Array<{ type: string; node?: string }>;
      const summarize = trace.find((event) => event.type === "summarize");
      assert.ok(summarize);
      assert.equal(summarize?.node, "context");
    },
  );
});

test("014 US3: explicit strategy overrides the router", async () => {
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  const router: RouterFn & { calls: number } = Object.assign(
    async () => {
      router.calls += 1;
      return { route: "react" as const, reason: "nao deveria" };
    },
    { calls: 0 },
  );
  await withServer(
    {
      registry: createRegistry({ react, "plan-and-execute": plan }),
      router,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "abra incidente",
        strategy: "plan-and-execute",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "from-plan");
      assert.equal(router.calls, 0);
      assert.deepEqual(plan.calls.length, 1);
      assert.deepEqual(react.calls, []);
      const trace = json.trace as Array<{
        type: string;
        override?: boolean;
        route?: string;
        reason?: string;
      }>;
      const routeEvent = trace.find((event) => event.type === "route");
      assert.equal(routeEvent?.override, true);
      assert.equal(routeEvent?.route, "plan-and-execute");
      assert.equal(routeEvent?.reason, "override do cliente");
    },
  );
});

test("014 US3: empty strategy returns 400", async () => {
  const react = fakeStrategy();
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status } = await postChat(baseUrl, { message: "oi", strategy: "" });
    assert.equal(status, 400);
    assert.deepEqual(react.calls, []);
  });
});

test("014 US3: strategy reflect runs reflection without double wrap", async () => {
  const react = fakeStrategy({ name: "react", answer: "refletido", llmCalls: 1 });
  let critiques = 0;
  await withServer(
    {
      registry: createRegistry({ react }),
      reflectionOpts: {
        critic: async () => {
          critiques += 1;
          return { approved: true, feedback: "ok" };
        },
      },
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "status",
        strategy: "reflect",
        reflect: true,
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "refletido");
      assert.equal(critiques, 1);
      const trace = json.trace as Array<{ type: string; node?: string }>;
      assert.equal(trace.some((event) => event.node === "reflect"), true);
    },
  );
});

test("014 US4: invalid router output returns 500 invalid_route", async () => {
  const react = fakeStrategy({ name: "react" });
  await withServer(
    {
      registry: createRegistry({ react }),
      router: async () => ({ route: "react", reason: "   " }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 500);
      assert.equal(json.error, "invalid_route");
      assert.deepEqual(react.calls, []);
    },
  );
});

test("014 US4: automatic route adds router cost to metrics", async () => {
  const react = fakeStrategy({
    name: "react",
    answer: "ok",
    llmCalls: 1,
    promptTokens: 10,
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      router: async () => ({
        route: "react",
        reason: "consulta",
        promptTokens: 5,
      }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).llmCalls, 2);
      assert.equal(metricsOf(json).promptTokens, 15);
      assert.equal(typeof metricsOf(json).latencyMs, "number");
    },
  );
});

test("014 US5: timeout still covers the graph run", async () => {
  const slow = fakeStrategy({ delayMs: 80 });
  await withServer(
    { registry: createRegistry({ react: slow }), timeoutMs: 20 },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 504);
      assert.equal(json.error, "timeout");
    },
  );
});

test("015 US3: POST /chat 200 reports primary modelUsed without fallback event", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    {
      registry: createRegistry({ react }),
      graph: resilientGraph({ answer: "ok" }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "oi",
        strategy: "react",
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).modelUsed, "primary-model");
      const trace = json.trace as Array<{ type: string }>;
      assert.equal(
        trace.some((event) => event.type === "fallback"),
        false,
      );
    },
  );
});

test("015 US3: POST /chat records fallback event and reserve modelUsed", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    {
      registry: createRegistry({ react }),
      graph: resilientGraph({
        primaryFailTimes: 2,
        answer: "fallback-answer",
      }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "oi",
        strategy: "react",
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).modelUsed, "fallback-model");
      const trace = json.trace as Array<{
        type: string;
        node?: string;
        from?: string;
        to?: string;
      }>;
      const fallback = trace.find((event) => event.type === "fallback");
      assert.ok(fallback);
      assert.equal(fallback?.node, "react");
      assert.equal(fallback?.from, "primary-model");
      assert.equal(fallback?.to, "fallback-model");
    },
  );
});

test("015 US3: primary retry success does not emit fallback", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    {
      registry: createRegistry({ react }),
      graph: resilientGraph({ primaryFailTimes: 1, answer: "retried" }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "oi",
        strategy: "react",
      });
      assert.equal(status, 200);
      assert.equal(metricsOf(json).modelUsed, "primary-model");
      const trace = json.trace as Array<{ type: string }>;
      assert.equal(
        trace.some((event) => event.type === "fallback"),
        false,
      );
    },
  );
});

test("015 US3: summarizer fallback emits event while answer modelUsed stays primary", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  await seedMessages(conversations, conversationId, 16);
  const primary = fakeChatModel({ failTimes: 0, result: "resumo primario" });
  const fallback = fakeChatModel({ failTimes: 0, result: "resumo reserva" });
  let summarizeCalls = 0;
  const summarize: SummarizeFn = async () => {
    summarizeCalls += 1;
    setCurrentModelNode("context");
    const model = createResilientModel({
      primary: fakeChatModel({ failTimes: 2, result: "x" }),
      fallback: fakeChatModel({ result: "resumo reserva" }),
      primaryId: "primary-model",
      fallbackId: "fallback-model",
    });
    return String(await model.invoke("batch"));
  };
  void primary;
  void fallback;

  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      summarize,
      graph: resilientGraph({ answer: "ok" }),
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "oi",
        strategy: "react",
        conversationId,
      });
      assert.equal(status, 200);
      assert.ok(summarizeCalls >= 1);
      assert.equal(metricsOf(json).modelUsed, "primary-model");
      const trace = json.trace as Array<{ type: string; node?: string }>;
      const fallbackEvent = trace.find((event) => event.type === "fallback");
      assert.ok(fallbackEvent);
      assert.equal(fallbackEvent?.node, "context");
    },
  );
});

test("015 US4: POST /chat returns 503 when both models fail and does not persist", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  await withServer(
    {
      registry: createRegistry({ react }),
      conversations,
      graph: {
        async run() {
          throw new ModelUnavailableError();
        },
      },
    },
    async (baseUrl, store) => {
      const { status, json } = await postChat(baseUrl, {
        message: "oi",
        conversationId,
      });
      assert.equal(status, 503);
      assert.equal(json.error, "model_unavailable");
      assert.equal("answer" in json, false);
      assert.equal((await store.listMessages(conversationId)).length, 0);
    },
  );
});

test("015 US4: timeout stays 504 and invalid body stays 400", async () => {
  const slow = fakeStrategy({ delayMs: 80 });
  await withServer(
    { registry: createRegistry({ react: slow }), timeoutMs: 20 },
    async (baseUrl) => {
      const timedOut = await postChat(baseUrl, { message: "oi" });
      assert.equal(timedOut.status, 504);
      const invalid = await postChat(baseUrl, { message: "" });
      assert.equal(invalid.status, 400);
    },
  );
});
