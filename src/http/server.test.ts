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
  ChatMetrics,
  Memory,
  ProductionRoute,
  ReasoningStrategy,
  RecallHit,
  RequestRecord,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import { FakeMemoryStore } from "../memory/fake-memory-store.js";
import {
  waitForPendingLearning,
  type DistillFn,
} from "../memory/learning-reflector.js";
import type { MemoryStore } from "../memory/memory-store.js";
import { setLogWriter } from "../obs/logger.js";
import { MemoryConversationStore } from "../store/memory-conversation-store.js";
import { MemoryConversationSummaryStore } from "../store/memory-summary-store.js";
import { MemoryRequestStore } from "../store/memory-request-store.js";
import type { RequestStore } from "../store/request-store.js";
import type { CriticFn } from "../strategies/reflect.js";

import { composeContextSources } from "./compose-input.js";
import { getApprovalTurnContext } from "../domain/approval-context.js";
import { ApprovalPendingError } from "../domain/errors.js";
import { MemoryPendingApprovalStore } from "../store/pending-approval-store.js";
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
  "conversations" | "memories" | "summaries" | "summarize" | "requests"
> & {
  conversations?: MemoryConversationStore;
  memories?: MemoryStore;
  summaries?: MemoryConversationSummaryStore;
  summarize?: SummarizeFn;
  router?: RouterFn;
  requests?: RequestStore;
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
    requests: RequestStore,
  ) => Promise<void>,
): Promise<void> {
  const conversations = deps.conversations ?? new MemoryConversationStore();
  const memories = deps.memories ?? new FakeMemoryStore();
  const summaries = deps.summaries ?? new MemoryConversationSummaryStore();
  const summarize = deps.summarize ?? fakeSummarizer().summarize;
  const router = deps.router ?? defaultTestRouter;
  const requests = deps.requests ?? new MemoryRequestStore();
  const app = createApp({
    ...deps,
    conversations,
    memories,
    summaries,
    summarize,
    router,
    requests,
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
      requests,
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
  init?: { raw?: string; contentType?: string; requestIdHeader?: string },
): Promise<{
  status: number;
  json: Record<string, unknown>;
  requestIdHeader: string | null;
}> {
  const headers: Record<string, string> = {
    "content-type": init?.contentType ?? "application/json",
  };
  if (init?.requestIdHeader !== undefined) {
    headers["x-request-id"] = init.requestIdHeader;
  }
  const response = await fetch(`${baseUrl}/chat`, {
    method: "POST",
    headers,
    body: init?.raw ?? JSON.stringify(body),
  });
  const json = (await response.json()) as Record<string, unknown>;
  return {
    status: response.status,
    json,
    requestIdHeader: response.headers.get("x-request-id"),
  };
}

async function getRequest(
  baseUrl: string,
  id: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}/requests/${id}`);
  const json = (await response.json()) as Record<string, unknown>;
  return { status: response.status, json };
}

async function getStats(
  baseUrl: string,
  since?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const query = since === undefined ? "" : `?since=${encodeURIComponent(since)}`;
  const response = await fetch(`${baseUrl}/stats${query}`);
  const json = (await response.json()) as Record<string, unknown>;
  return { status: response.status, json };
}

const STATS_NOW = Date.parse("2026-12-22T21:00:00.000Z");
const HOUR_MS = 3_600_000;

function statsMetrics(partial: Partial<ChatMetrics> = {}): ChatMetrics {
  return {
    llmCalls: 1,
    latencyMs: 10,
    historyMessages: 0,
    promptTokens: 40,
    modelUsed: "openai/gpt-4o-mini",
    contextBreakdown: { currentMessage: 1, history: 0, memories: 0 },
    ...partial,
  };
}

function routeTrace(route: ProductionRoute): TraceEvent[] {
  return [
    {
      type: "route",
      content: `${route} — teste`,
      node: "router",
      route,
      reason: "teste",
      override: false,
    },
  ];
}

async function saveStatsRequest(
  store: RequestStore,
  input: {
    requestId: string;
    status: number;
    createdAt: number;
    metrics: ChatMetrics | null;
    route: ProductionRoute | null;
  },
): Promise<void> {
  const record: RequestRecord = {
    requestId: input.requestId,
    conversationId: null,
    status: input.status,
    createdAt: new Date(input.createdAt),
    metrics: input.metrics,
  };
  await store.save(
    record,
    input.route === null ? [] : routeTrace(input.route),
  );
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

test("016 US1: POST /chat 200 returns the same requestId in body and x-request-id", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json, requestIdHeader } = await postChat(baseUrl, {
      message: "liste alertas ativos",
    });
    assert.equal(status, 200);
    assert.equal(typeof json.requestId, "string");
    assert.ok(String(json.requestId).length > 0);
    assert.equal(json.requestId, requestIdHeader);
    assert.equal(typeof json.conversationId, "string");
    assert.ok(Array.isArray(json.trace));
    assert.equal(typeof json.answer, "string");
  });
});

test("016 US1: two POST /chat calls return distinct requestId values", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const first = await postChat(baseUrl, { message: "um" });
    const second = await postChat(baseUrl, { message: "dois" });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.notEqual(first.json.requestId, second.json.requestId);
  });
});

test("016 US1: POST /chat errors include requestId in body and header", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    { registry: createRegistry({ react }), timeoutMs: 20 },
    async (baseUrl) => {
      const invalid = await postChat(baseUrl, { message: "" });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.json.requestId, invalid.requestIdHeader);

      const missing = await postChat(baseUrl, {
        message: "oi",
        conversationId: "conv-missing",
      });
      assert.equal(missing.status, 404);
      assert.equal(missing.json.requestId, missing.requestIdHeader);

      const unknown = await postChat(baseUrl, {
        message: "oi",
        strategy: "nao-existe",
      });
      assert.equal(unknown.status, 422);
      assert.equal(unknown.json.requestId, unknown.requestIdHeader);
    },
  );

  const slow = fakeStrategy({ delayMs: 80 });
  await withServer(
    { registry: createRegistry({ react: slow }), timeoutMs: 20 },
    async (baseUrl) => {
      const timedOut = await postChat(baseUrl, { message: "oi" });
      assert.equal(timedOut.status, 504);
      assert.equal(timedOut.json.requestId, timedOut.requestIdHeader);
    },
  );

  await withServer(
    {
      registry: createRegistry({ react }),
      graph: {
        async run() {
          throw new ModelUnavailableError();
        },
      },
    },
    async (baseUrl) => {
      const unavailable = await postChat(baseUrl, { message: "oi" });
      assert.equal(unavailable.status, 503);
      assert.equal(unavailable.json.requestId, unavailable.requestIdHeader);
    },
  );
});

test("016 US1: POST /chat ignores inbound x-request-id", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const inbound = "client-supplied-id";
    const { status, json, requestIdHeader } = await postChat(
      baseUrl,
      { message: "oi" },
      { requestIdHeader: inbound },
    );
    assert.equal(status, 200);
    assert.notEqual(json.requestId, inbound);
    assert.equal(json.requestId, requestIdHeader);
  });
});

test("016 US1: invalid JSON still returns requestId", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json, requestIdHeader } = await postChat(
      baseUrl,
      {},
      { raw: "{", contentType: "application/json" },
    );
    assert.equal(status, 400);
    assert.equal(json.requestId, requestIdHeader);
    assert.equal(typeof json.requestId, "string");
  });
});

test("016 US2: successful POST /chat persists metrics and ordered trace", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await withServer(
    { registry: createRegistry({ react }), requests },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "liste alertas ativos",
      });
      assert.equal(status, 200);
      const saved = await requests.get(String(json.requestId));
      assert.ok(saved);
      assert.equal(saved?.status, 200);
      assert.deepEqual(saved?.metrics, json.metrics);
      assert.deepEqual(saved?.trace, json.trace);
      assert.ok(saved?.trace.every((event) => event.node !== undefined));
      assert.equal(saved?.trace[0]?.type, "route");
    },
  );
});

test("016 US2: failed POST /chat persists status and empty trace", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await withServer(
    { registry: createRegistry({ react }), requests },
    async (baseUrl) => {
      const invalid = await postChat(baseUrl, { message: "" });
      assert.equal(invalid.status, 400);
      const savedInvalid = await requests.get(String(invalid.json.requestId));
      assert.equal(savedInvalid?.status, 400);
      assert.deepEqual(savedInvalid?.trace, []);
      assert.equal(savedInvalid?.metrics, null);
    },
  );

  const unavailableRequests = new MemoryRequestStore();
  await withServer(
    {
      registry: createRegistry({ react }),
      requests: unavailableRequests,
      graph: {
        async run() {
          throw new ModelUnavailableError();
        },
      },
    },
    async (baseUrl) => {
      const unavailable = await postChat(baseUrl, { message: "oi" });
      assert.equal(unavailable.status, 503);
      const saved = await unavailableRequests.get(
        String(unavailable.json.requestId),
      );
      assert.equal(saved?.status, 503);
      assert.deepEqual(saved?.trace, []);
    },
  );
});

test("016 US2: save failure after a completed turn returns 500 with requestId", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests: RequestStore = {
    async save() {
      throw new Error("disk full");
    },
    async get() {
      return null;
    },
    async listSince() {
      return [];
    },
  };
  await withServer(
    { registry: createRegistry({ react }), requests },
    async (baseUrl) => {
      const { status, json, requestIdHeader } = await postChat(baseUrl, {
        message: "oi",
      });
      assert.equal(status, 500);
      assert.equal(json.requestId, requestIdHeader);
      assert.equal("answer" in json, false);
    },
  );
});

test("016 US3: GET /requests/:id returns record metrics and ordered trace", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const chat = await postChat(baseUrl, { message: "liste alertas ativos" });
    assert.equal(chat.status, 200);
    const lookup = await getRequest(baseUrl, String(chat.json.requestId));
    assert.equal(lookup.status, 200);
    assert.equal(lookup.json.requestId, chat.json.requestId);
    assert.equal(lookup.json.conversationId, chat.json.conversationId);
    assert.equal(lookup.json.status, 200);
    assert.equal(typeof lookup.json.createdAt, "string");
    assert.deepEqual(lookup.json.metrics, chat.json.metrics);
    assert.deepEqual(lookup.json.trace, chat.json.trace);
  });
});

test("016 US3: GET /requests/:id unknown id returns 404", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const lookup = await getRequest(baseUrl, "missing-request-id");
    assert.equal(lookup.status, 404);
    assert.equal(lookup.json.error, "request_not_found");
    assert.equal(lookup.json.requestId, "missing-request-id");
  });
});

test("016 US3: GET /requests/:id blank id returns 400", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const lookup = await getRequest(baseUrl, "%20");
    assert.equal(lookup.status, 400);
    assert.equal(lookup.json.error, "validation_error");
  });
});

test("016 US3: GET /requests/:id returns persisted failed chat", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const invalid = await postChat(baseUrl, { message: "" });
    const lookup = await getRequest(baseUrl, String(invalid.json.requestId));
    assert.equal(lookup.status, 200);
    assert.equal(lookup.json.status, 400);
    assert.equal(lookup.json.metrics, null);
    assert.deepEqual(lookup.json.trace, []);
  });
});

test("016 US4: POST /chat emits chat.trace JSON lines without payload", async () => {
  const react = fakeStrategy({ answer: "resposta-secreta" });
  const lines: string[] = [];
  setLogWriter((line) => {
    lines.push(line);
  });
  try {
    await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
      const message = "mensagem-do-plantao-xyz";
      const { status, json } = await postChat(baseUrl, { message });
      assert.equal(status, 200);
      const parsed = lines
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const trace = json.trace as Array<{ type: string; node: string }>;
      const traceLogs = parsed.filter((event) => event.event === "chat.trace");
      assert.ok(traceLogs.length >= trace.length);
      for (const event of traceLogs) {
        assert.equal(event.requestId, json.requestId);
        assert.equal(typeof event.type, "string");
        assert.equal(typeof event.node, "string");
      }
      const joined = lines.join("");
      assert.equal(joined.includes(message), false);
      assert.equal(joined.includes("resposta-secreta"), false);
      assert.equal(joined.includes("obs:"), false);
    });
  } finally {
    setLogWriter(null);
  }
});

test("016 US4: logger write failure does not change a successful 200", async () => {
  const react = fakeStrategy({ answer: "ok" });
  setLogWriter(() => {
    throw new Error("stdout closed");
  });
  try {
    await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "oi" });
      assert.equal(status, 200);
      assert.equal(json.answer, "ok");
    });
  } finally {
    setLogWriter(null);
  }
});

test("017 US1: GET /stats?since=24h returns total 3 and errors 1", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "a",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await saveStatsRequest(requests, {
    requestId: "b",
    status: 200,
    createdAt: STATS_NOW - 2 * HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await saveStatsRequest(requests, {
    requestId: "c",
    status: 400,
    createdAt: STATS_NOW - 3 * HOUR_MS,
    metrics: null,
    route: null,
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.since, "24h");
      assert.equal(json.total, 3);
      assert.equal(json.errors, 1);
    },
  );
});

test("017 US1: GET /stats excludes a request older than 24 hours", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "recent",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await saveStatsRequest(requests, {
    requestId: "old",
    status: 500,
    createdAt: STATS_NOW - 25 * HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.total, 1);
      assert.equal(json.errors, 0);
    },
  );
});

test("017 US1: GET /stats empty window returns zeros", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    {
      registry: createRegistry({ react }),
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.total, 0);
      assert.equal(json.errors, 0);
      assert.equal(json.tokens, 0);
      assert.equal(json.cost, 0);
      assert.deepEqual(json.latencyMs, { p50: 0, p95: 0 });
      assert.deepEqual(json.byRoute, {});
      assert.deepEqual(json.byModel, {});
    },
  );
});

test("017 US1: request at the window start is included", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "bound",
    status: 200,
    createdAt: STATS_NOW - 24 * HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.total, 1);
    },
  );
});

test("017 US2: GET /stats returns tokens, cost and latency percentiles", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  const latencies = [10, 20, 30, 40, 100];
  const tokens = [100, 50, 80, 10, 10];
  for (const [index, latencyMs] of latencies.entries()) {
    await saveStatsRequest(requests, {
      requestId: `lat-${index}`,
      status: 200,
      createdAt: STATS_NOW - HOUR_MS,
      metrics: statsMetrics({
        latencyMs,
        promptTokens: tokens[index] ?? 0,
        modelUsed: index === 2 ? "meta/llama:free" : "openai/gpt-4o-mini",
      }),
      route: "react",
    });
  }
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.tokens, 250);
      assert.equal(json.cost, 170);
      assert.deepEqual(json.latencyMs, { p50: 30, p95: 100 });
    },
  );
});

test("017 US3: GET /stats byRoute and byModel totals sum to total", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "r1",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics({
      modelUsed: "openai/gpt-4o-mini",
      promptTokens: 100,
    }),
    route: "react",
  });
  await saveStatsRequest(requests, {
    requestId: "r2",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics({
      modelUsed: "meta/llama:free",
      promptTokens: 80,
    }),
    route: "react",
  });
  await saveStatsRequest(requests, {
    requestId: "p1",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics({
      modelUsed: "openai/gpt-4o-mini",
      promptTokens: 20,
    }),
    route: "plan-and-execute",
  });
  await saveStatsRequest(requests, {
    requestId: "err",
    status: 503,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: null,
    route: null,
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const { status, json } = await getStats(baseUrl, "24h");
      assert.equal(status, 200);
      assert.equal(json.total, 4);
      const byRoute = json.byRoute as Record<string, { total: number }>;
      const byModel = json.byModel as Record<
        string,
        { total: number; tokens: number; cost: number }
      >;
      assert.equal(byRoute.react?.total, 2);
      assert.equal(byRoute["plan-and-execute"]?.total, 1);
      assert.equal(byRoute.unknown?.total, 1);
      assert.equal(byModel["openai/gpt-4o-mini"]?.total, 2);
      assert.equal(byModel["meta/llama:free"]?.tokens, 80);
      assert.equal(byModel["meta/llama:free"]?.cost, 0);
      assert.equal(byModel.unknown?.total, 1);
      const routeSum = Object.values(byRoute).reduce(
        (sum, group) => sum + group.total,
        0,
      );
      const modelSum = Object.values(byModel).reduce(
        (sum, group) => sum + group.total,
        0,
      );
      assert.equal(routeSum, json.total);
      assert.equal(modelSum, json.total);
    },
  );
});

test("017 US4: GET /stats?since=ontem returns 400", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const { status, json } = await getStats(baseUrl, "ontem");
    assert.equal(status, 400);
    assert.equal(json.error, "validation_error");
    assert.equal("total" in json, false);
  });
});

test("017 US4: omitted since equals 24h", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "recent",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const omitted = await getStats(baseUrl);
      const explicit = await getStats(baseUrl, "24h");
      assert.equal(omitted.status, 200);
      assert.equal(omitted.json.since, "24h");
      assert.equal(omitted.json.total, explicit.json.total);
      assert.equal(omitted.json.errors, explicit.json.errors);
    },
  );
});

test("017 US4: since=0h, since=24 and empty since return 400", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    for (const since of ["0h", "24", ""]) {
      const { status, json } = await getStats(baseUrl, since);
      assert.equal(status, 400);
      assert.equal(json.error, "validation_error");
    }
  });
});

test("017 US5: GET /stats does not persist a new request", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const requests = new MemoryRequestStore();
  await saveStatsRequest(requests, {
    requestId: "only",
    status: 200,
    createdAt: STATS_NOW - HOUR_MS,
    metrics: statsMetrics(),
    route: "react",
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      requests,
      now: () => STATS_NOW,
    },
    async (baseUrl) => {
      const first = await getStats(baseUrl, "24h");
      const second = await getStats(baseUrl, "24h");
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(first.json.total, 1);
      assert.equal(second.json.total, 1);
      const listed = await requests.listSince(0);
      assert.equal(listed.length, 1);
    },
  );
});

test("018 US5: CORS preflight for war room origin", async () => {
  const react = fakeStrategy({ answer: "ok" });
  await withServer(
    { registry: createRegistry({ react }) },
    async (baseUrl) => {
      const response = await fetch(`${baseUrl}/chat`, {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:5173" },
      });
      assert.equal(response.status, 204);
      assert.equal(
        response.headers.get("access-control-allow-origin"),
        "http://localhost:5173",
      );
    },
  );
});

test("018 US3: POST /chat returns 202 when approval is pending", async () => {
  const graph: ProductionGraph = {
    async run() {
      throw new ApprovalPendingError({
        pendingApprovalId: "pending-1",
        conversationId: "conv-pending",
        summary: "Abrir incidente teste",
        tool: "open_incident",
        toolArgs: { title: "t", service: "payments", severity: "high" },
      });
    },
  };
  await withServer(
    {
      registry: createRegistry({ react: fakeStrategy() }),
      graph,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, { message: "abra incidente" });
      assert.equal(status, 202);
      assert.equal(json.pendingApprovalId, "pending-1");
      assert.equal(json.summary, "Abrir incidente teste");
    },
  );
});

test("018 US3: 202 is returned before a hanging graph times out", async () => {
  const graph: ProductionGraph = {
    async run() {
      const ctx = getApprovalTurnContext();
      if (ctx !== undefined) {
        ctx.pendingError = new ApprovalPendingError({
          pendingApprovalId: "pending-hang",
          conversationId: ctx.conversationId,
          summary: "Abrir incidente hang",
          tool: "open_incident",
          toolArgs: { title: "hang", service: "payments", severity: "high" },
        });
      }
      await new Promise(() => {
        // Never resolves — LangGraph would keep going after swallowing the tool error.
      });
      return {
        answer: "late",
        trace: [],
        metrics: { llmCalls: 0, latencyMs: 0 },
      };
    },
  };
  await withServer(
    {
      registry: createRegistry({ react: fakeStrategy() }),
      graph,
      timeoutMs: 5_000,
    },
    async (baseUrl) => {
      const started = Date.now();
      const { status, json } = await postChat(baseUrl, { message: "abra incidente" });
      assert.equal(status, 202);
      assert.equal(json.pendingApprovalId, "pending-hang");
      assert.ok(Date.now() - started < 2_000);
    },
  );
});

test("018 US3: deny pending approval", async () => {
  const react = fakeStrategy({ answer: "ok" });
  const pendingApprovals = new MemoryPendingApprovalStore();
  const conversations = new MemoryConversationStore();
  const conversationId = await conversations.create();
  const created = await pendingApprovals.create({
    conversationId,
    message: "negar ação",
    userId: null,
    tool: "open_incident",
    toolArgs: { title: "x", service: "auth", severity: "low" },
    summary: "Abrir incidente x",
    requestId: "req-deny",
  });
  await withServer(
    {
      registry: createRegistry({ react }),
      pendingApprovals,
      conversations,
    },
    async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/approvals/${created.id}/decide`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decision: "deny" }),
        },
      );
      const json = (await response.json()) as Record<string, unknown>;
      assert.equal(response.status, 200);
      assert.match(String(json.answer), /negada/i);
      assert.equal(json.conversationId, conversationId);
    },
  );
});

test("020 US4: strategy team override uses the team graph", async () => {
  const team = fakeStrategy({ name: "team", answer: "from-team" });
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  await withServer(
    {
      registry: createRegistry({ react }),
      team,
    },
    async (baseUrl) => {
      const { status, json } = await postChat(baseUrl, {
        message: "coordene analise e plano",
        strategy: "team",
      });
      assert.equal(status, 200);
      assert.equal(json.answer, "from-team");
      const routeEvent = (json.trace as TraceEvent[]).find((event) => event.type === "route");
      assert.equal(routeEvent?.route, "team");
      assert.equal(routeEvent?.override, true);
    },
  );
});
