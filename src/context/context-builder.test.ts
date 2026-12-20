import assert from "node:assert/strict";
import test from "node:test";

import type { ConversationMessage, RecallHit } from "../domain/types.js";

import {
  buildContext,
  defaultContextBudgets,
  formatCurrentMessage,
  formatMemories,
  formatWindow,
  readContextBudgets,
} from "./context-builder.js";
import { estimateTokens } from "./tokens.js";

function message(
  role: ConversationMessage["role"],
  content: string,
): ConversationMessage {
  return {
    conversationId: "conv-test",
    role,
    content,
    createdAt: new Date("2026-12-20T00:00:00.000Z"),
  };
}

function hit(
  id: string,
  fact: string,
  score: number,
  createdAt = "2026-12-20T00:00:00.000Z",
): RecallHit {
  return {
    id,
    userId: "ana",
    fact,
    score,
    createdAt: new Date(createdAt),
  };
}

function budgets(overrides?: {
  summary?: number;
  window?: number;
  memories?: number;
}) {
  const defaults = defaultContextBudgets();
  return {
    summary: {
      ...defaults.summary,
      limit: overrides?.summary ?? defaults.summary.limit,
      source: "env" as const,
    },
    window: {
      ...defaults.window,
      limit: overrides?.window ?? defaults.window.limit,
      source: "env" as const,
    },
    memories: {
      ...defaults.memories,
      limit: overrides?.memories ?? defaults.memories.limit,
      source: "env" as const,
    },
  };
}

test("readContextBudgets defaults to 200/1200/300", () => {
  const parsed = readContextBudgets({});
  assert.equal(parsed.summary.limit, 200);
  assert.equal(parsed.window.limit, 1200);
  assert.equal(parsed.memories.limit, 300);
  assert.equal(parsed.summary.source, "default");
  assert.equal(parsed.window.source, "default");
  assert.equal(parsed.memories.source, "default");
});

test("readContextBudgets accepts valid CONTEXT_BUDGET_* overrides", () => {
  const parsed = readContextBudgets({
    CONTEXT_BUDGET_SUMMARY: "40",
    CONTEXT_BUDGET_WINDOW: "80",
    CONTEXT_BUDGET_MEMORIES: "20",
  });
  assert.equal(parsed.summary.limit, 40);
  assert.equal(parsed.window.limit, 80);
  assert.equal(parsed.memories.limit, 20);
  assert.equal(parsed.summary.source, "env");
  assert.equal(parsed.window.envName, "CONTEXT_BUDGET_WINDOW");
});

test("readContextBudgets falls back on invalid CONTEXT_BUDGET_*", () => {
  const parsed = readContextBudgets({
    CONTEXT_BUDGET_SUMMARY: "",
    CONTEXT_BUDGET_WINDOW: "nope",
    CONTEXT_BUDGET_MEMORIES: "-3",
  });
  assert.equal(parsed.summary.limit, 200);
  assert.equal(parsed.window.limit, 1200);
  assert.equal(parsed.memories.limit, 300);
  assert.equal(parsed.summary.source, "default");

  const fractional = readContextBudgets({
    CONTEXT_BUDGET_WINDOW: "12.5",
  });
  assert.equal(fractional.window.limit, 1200);
});

test("buildContext keeps sections below default budgets and ends with the current message", () => {
  const assembled = buildContext({
    system: "Voce e o copiloto de plantao.",
    memories: [hit("mem-1", "prefere cafe", 0.9)],
    summary: "Decisao: freeze ate dia 15.",
    window: [message("user", "oi"), message("assistant", "ola")],
    message: "e agora?",
    budgets: defaultContextBudgets(),
  });

  assert.equal(assembled.system, "Voce e o copiloto de plantao.");
  assert.match(assembled.memories, /prefere cafe/);
  assert.match(assembled.summary, /freeze ate dia 15/);
  assert.match(assembled.window, /user: oi/);
  assert.equal(assembled.currentMessage, formatCurrentMessage("e agora?"));
  assert.ok(assembled.input.startsWith("Voce e o copiloto de plantao."));
  assert.ok(assembled.input.endsWith(assembled.currentMessage));
  assert.ok(
    assembled.input.indexOf("Memórias relevantes:") <
      assembled.input.indexOf("Resumo da conversa:"),
  );
  assert.ok(
    assembled.input.indexOf("Resumo da conversa:") <
      assembled.input.indexOf("Histórico da conversa:"),
  );
});

test("buildContext omits absent memories, summary, and window", () => {
  const assembled = buildContext({
    system: "sistema",
    memories: [],
    summary: null,
    window: [],
    message: "pedido",
    budgets: defaultContextBudgets(),
  });
  assert.equal(assembled.memories, "");
  assert.equal(assembled.summary, "");
  assert.equal(assembled.window, "");
  assert.equal(assembled.input.includes("Memórias relevantes:"), false);
  assert.equal(assembled.input.includes("Resumo da conversa:"), false);
  assert.equal(assembled.input.includes("Histórico da conversa:"), false);
  assert.match(assembled.input, /sistema/);
  assert.match(assembled.input, /Pedido atual:\npedido/);
});

test("buildContext first turn without extra sections keeps the raw message", () => {
  const assembled = buildContext({
    message: "liste alertas",
    budgets: defaultContextBudgets(),
  });
  assert.equal(assembled.input, "liste alertas");
  assert.equal(assembled.currentMessage, "liste alertas");
  assert.equal(assembled.historyMessages, 0);
});

test("low window budget drops oldest messages first and keeps the newest", () => {
  const window = [
    message("user", "antiga-aaaa"),
    message("assistant", "meio-bbbb"),
    message("user", "recente-cccc"),
  ];
  const assembled = buildContext({
    window,
    message: "agora",
    budgets: budgets({ window: estimateTokens(formatWindow(window.slice(1))) }),
  });
  assert.equal(assembled.window.includes("antiga-aaaa"), false);
  assert.equal(assembled.window.includes("meio-bbbb"), true);
  assert.equal(assembled.window.includes("recente-cccc"), true);
  assert.equal(assembled.historyMessages, 2);
  assert.deepEqual(
    assembled.windowMessages.map((entry) => entry.content),
    ["meio-bbbb", "recente-cccc"],
  );
});

test("low memories budget drops lowest score first and keeps the highest", () => {
  const memories = [
    hit("high", "fato-alto-relevante", 0.95),
    hit("mid", "fato-medio-xxxx", 0.6),
    hit("low", "fato-baixo-yyyyyyyy", 0.31),
  ];
  const assembled = buildContext({
    memories,
    message: "agora",
    budgets: budgets({
      memories: estimateTokens(formatMemories(memories.slice(0, 2))),
    }),
  });
  assert.equal(assembled.memories.includes("fato-baixo-yyyyyyyy"), false);
  assert.equal(assembled.memories.includes("fato-alto-relevante"), true);
  assert.equal(assembled.memories.includes("fato-medio-xxxx"), true);
  assert.deepEqual(
    assembled.memoryHits.map((entry) => entry.id),
    ["high", "mid"],
  );
});

test("memory drop ties fall back to older createdAt then smaller id", () => {
  const memories = [
    hit("b", "fato-b-longo-xxxxxxxxxx", 0.5, "2026-12-20T00:00:02.000Z"),
    hit("a", "fato-a-longo-xxxxxxxxxx", 0.5, "2026-12-20T00:00:01.000Z"),
    hit("c", "fato-c", 0.9, "2026-12-20T00:00:03.000Z"),
  ];
  const assembled = buildContext({
    memories,
    message: "agora",
    budgets: budgets({
      memories: estimateTokens(
        formatMemories([memories[2]!, memories[0]!]),
      ),
    }),
  });
  assert.equal(assembled.memoryHits.some((entry) => entry.id === "a"), false);
  assert.equal(assembled.memoryHits.some((entry) => entry.id === "c"), true);
});

test("long system and current message stay intact under low budgets", () => {
  const system = `SISTEMA-${"x".repeat(400)}`;
  const current = `PEDIDO-${"y".repeat(400)}`;
  const assembled = buildContext({
    system,
    memories: [hit("mem-1", "fato", 0.9)],
    summary: "resumo curto",
    window: [message("user", "oi")],
    message: current,
    budgets: budgets({ summary: 1, window: 1, memories: 1 }),
  });
  assert.equal(assembled.system, system);
  assert.equal(assembled.currentMessage, formatCurrentMessage(current));
  assert.ok(assembled.input.includes(system));
  assert.ok(assembled.input.includes(current));
});

test("summary above budget is truncated from the end and keeps the prefix", () => {
  const body = `DECISAO-INICIO ${"resumo ".repeat(80)}FIM`;
  const assembled = buildContext({
    summary: body,
    message: "agora",
    budgets: budgets({ summary: 20 }),
  });
  assert.ok(assembled.summary.startsWith("Resumo da conversa:\nDECISAO-INICIO"));
  assert.equal(assembled.summary.includes("FIM"), false);
  assert.ok(estimateTokens(assembled.summary) <= 20);
});

test("overflowing only the window budget leaves memories and summary intact", () => {
  const memories = [hit("mem-1", "fato-memoria", 0.9)];
  const summary = "Decisao preservada.";
  const window = [
    message("user", "antiga-zzzzzzzz"),
    message("assistant", "nova"),
  ];
  const assembled = buildContext({
    memories,
    summary,
    window,
    message: "agora",
    budgets: budgets({
      window: estimateTokens(formatWindow(window.slice(1))),
    }),
  });
  assert.equal(assembled.window.includes("antiga-zzzzzzzz"), false);
  assert.match(assembled.memories, /fato-memoria/);
  assert.match(assembled.summary, /Decisao preservada/);
});

test("a single remaining window message or top memory stays even above budget", () => {
  const window = [message("user", `unica-${"w".repeat(200)}`)];
  const memories = [hit("top", `fato-${"m".repeat(200)}`, 0.99)];
  const assembled = buildContext({
    window,
    memories,
    message: "agora",
    budgets: budgets({ window: 1, memories: 1 }),
  });
  assert.equal(assembled.historyMessages, 1);
  assert.equal(assembled.memoryHits.length, 1);
  assert.match(assembled.window, /unica-/);
  assert.match(assembled.memories, /fato-/);
});
