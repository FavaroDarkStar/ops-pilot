import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { createRegistry, resolveStrategy } from "../agents/index.js";
import type { ReasoningStrategy, StrategyResult } from "../domain/types.js";
import type { CriticFn } from "../strategies/reflect.js";

import { createApp, type ChatAppDeps } from "./server.js";

interface FakeStrategy extends ReasoningStrategy {
  calls: string[];
}

function fakeStrategy(options?: {
  name?: string;
  answer?: string;
  delayMs?: number;
  llmCalls?: number;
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
        metrics: { llmCalls: options?.llmCalls ?? 1, latencyMs: 5 },
      };
    },
  };
}

async function withServer(
  deps: ChatAppDeps,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = createApp(deps);
  const server = app.listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", () => resolve());
    server.once("error", reject);
  });
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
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

test("US1: POST /chat happy path with fake react strategy", async () => {
  const react = fakeStrategy({ name: "react", answer: "alertas ok" });
  await withServer({ registry: createRegistry({ react }) }, async (baseUrl) => {
    const started = Date.now();
    const { status, json } = await postChat(baseUrl, { message: "liste alertas ativos" });
    assert.equal(status, 200);
    assert.equal(json.answer, "alertas ok");
    assert.ok(Array.isArray(json.trace));
    assert.equal(typeof (json.metrics as { llmCalls: number }).llmCalls, "number");
    assert.equal(typeof (json.metrics as { latencyMs: number }).latencyMs, "number");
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
      const metrics = json.metrics as { llmCalls: number };
      assert.equal(metrics.llmCalls, 2);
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

test("US2: omitted strategy and reflect default to react without reflection", async () => {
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

test("US4: custom registry key works without changing the route", async () => {
  const echo = fakeStrategy({ name: "echo", answer: "custom" });
  await withServer({ registry: createRegistry({ echo }) }, async (baseUrl) => {
    const { status, json } = await postChat(baseUrl, {
      message: "ping",
      strategy: "echo",
    });
    assert.equal(status, 200);
    assert.equal(json.answer, "custom");
    assert.deepEqual(echo.calls, ["ping"]);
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
