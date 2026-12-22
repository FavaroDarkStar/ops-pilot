import assert from "node:assert/strict";
import test from "node:test";

import type { ChatMetrics, StatsFact } from "../domain/types.js";

import {
  aggregateStats,
  nearestRank,
  parseSince,
  turnCost,
} from "./stats.js";

const NOW = Date.parse("2026-12-22T21:00:00.000Z");

function metrics(partial: Partial<ChatMetrics> = {}): ChatMetrics {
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

function fact(partial: Partial<StatsFact> = {}): StatsFact {
  return {
    status: 200,
    createdAt: new Date(NOW),
    metrics: metrics(),
    route: "react",
    ...partial,
  };
}

test("parseSince accepts 24h, 1h and 7d and rejects ontem", () => {
  const day = parseSince("24h", NOW);
  assert.ok(day);
  assert.equal(day?.since, "24h");
  assert.equal(day?.durationMs, 24 * 3_600_000);
  assert.equal(day?.sinceMs, NOW - 24 * 3_600_000);

  const hour = parseSince("1h", NOW);
  assert.equal(hour?.durationMs, 3_600_000);

  const week = parseSince("7d", NOW);
  assert.equal(week?.durationMs, 7 * 86_400_000);

  assert.equal(parseSince("ontem", NOW), null);
  assert.equal(parseSince("0h", NOW), null);
  assert.equal(parseSince("24", NOW), null);
  assert.equal(parseSince("", NOW), null);
});

test("turnCost is 0 for :free and promptTokens otherwise", () => {
  assert.equal(turnCost("openai/gpt-4o-mini", 100), 100);
  assert.equal(turnCost("meta/llama:free", 80), 0);
  assert.equal(turnCost("vendor:free-tier", 10), 0);
  assert.equal(turnCost("openrouter/free", 3945), 0);
  assert.equal(turnCost(null, 50), 0);
});

test("nearestRank of 10,20,30,40,100 is 30 at p50 and 100 at p95", () => {
  const sorted = [10, 20, 30, 40, 100];
  assert.equal(nearestRank(sorted, 50), 30);
  assert.equal(nearestRank(sorted, 95), 100);
  assert.equal(nearestRank([], 50), 0);
  assert.equal(nearestRank([42], 50), 42);
  assert.equal(nearestRank([42], 95), 42);
});

test("aggregateStats counts total and errors", () => {
  const stats = aggregateStats(
    [
      fact({ status: 200 }),
      fact({ status: 200 }),
      fact({ status: 400, metrics: null, route: null }),
    ],
    "24h",
  );
  assert.equal(stats.total, 3);
  assert.equal(stats.errors, 1);
});

test("aggregateStats sums paid tokens and cost", () => {
  const stats = aggregateStats(
    [
      fact({ metrics: metrics({ promptTokens: 100, latencyMs: 10 }) }),
      fact({ metrics: metrics({ promptTokens: 50, latencyMs: 20 }) }),
    ],
    "24h",
  );
  assert.equal(stats.tokens, 150);
  assert.equal(stats.cost, 150);
});

test("aggregateStats includes :free tokens and zeros that turn cost", () => {
  const stats = aggregateStats(
    [
      fact({
        metrics: metrics({
          promptTokens: 80,
          modelUsed: "meta/llama:free",
          latencyMs: 20,
        }),
      }),
    ],
    "24h",
  );
  assert.equal(stats.tokens, 80);
  assert.equal(stats.cost, 0);
});

test("aggregateStats nearest-rank p50/p95 of known latencies", () => {
  const latencies = [10, 20, 30, 40, 100];
  const stats = aggregateStats(
    latencies.map((latencyMs) => fact({ metrics: metrics({ latencyMs }) })),
    "24h",
  );
  assert.equal(stats.latencyMs.p50, 30);
  assert.equal(stats.latencyMs.p95, 100);
});

test("aggregateStats skips metrics-less requests in percentiles", () => {
  const stats = aggregateStats(
    [
      fact({ metrics: metrics({ latencyMs: 40, promptTokens: 10 }) }),
      fact({ status: 500, metrics: null, route: null }),
    ],
    "24h",
  );
  assert.equal(stats.tokens, 10);
  assert.equal(stats.cost, 10);
  assert.equal(stats.latencyMs.p50, 40);
  assert.equal(stats.latencyMs.p95, 40);
});

test("aggregateStats groups byRoute", () => {
  const stats = aggregateStats(
    [
      fact({ route: "react" }),
      fact({ route: "react" }),
      fact({ route: "plan-and-execute" }),
    ],
    "24h",
  );
  assert.equal(stats.byRoute.react?.total, 2);
  assert.equal(stats.byRoute["plan-and-execute"]?.total, 1);
  assert.equal(
    Object.values(stats.byRoute).reduce((sum, group) => sum + group.total, 0),
    stats.total,
  );
});

test("aggregateStats groups byModel with tokens and cost", () => {
  const stats = aggregateStats(
    [
      fact({
        metrics: metrics({
          modelUsed: "openai/gpt-4o-mini",
          promptTokens: 100,
        }),
      }),
      fact({
        metrics: metrics({
          modelUsed: "meta/llama:free",
          promptTokens: 80,
        }),
      }),
    ],
    "24h",
  );
  assert.equal(stats.byModel["openai/gpt-4o-mini"]?.total, 1);
  assert.equal(stats.byModel["openai/gpt-4o-mini"]?.tokens, 100);
  assert.equal(stats.byModel["openai/gpt-4o-mini"]?.cost, 100);
  assert.equal(stats.byModel["meta/llama:free"]?.total, 1);
  assert.equal(stats.byModel["meta/llama:free"]?.tokens, 80);
  assert.equal(stats.byModel["meta/llama:free"]?.cost, 0);
});

test("aggregateStats puts missing route and model in unknown", () => {
  const stats = aggregateStats(
    [fact({ status: 503, metrics: null, route: null })],
    "24h",
  );
  assert.equal(stats.total, 1);
  assert.equal(stats.errors, 1);
  assert.equal(stats.byRoute.unknown?.total, 1);
  assert.equal(stats.byModel.unknown?.total, 1);
  assert.equal(stats.byRoute.unknown?.errors, 1);
});

test("aggregateStats empty window is zeros and empty recortes", () => {
  const stats = aggregateStats([], "24h");
  assert.equal(stats.since, "24h");
  assert.equal(stats.total, 0);
  assert.equal(stats.errors, 0);
  assert.equal(stats.tokens, 0);
  assert.equal(stats.cost, 0);
  assert.equal(stats.latencyMs.p50, 0);
  assert.equal(stats.latencyMs.p95, 0);
  assert.deepEqual(stats.byRoute, {});
  assert.deepEqual(stats.byModel, {});
});
