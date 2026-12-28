import assert from "node:assert/strict";
import test from "node:test";

import { buildContext } from "../context/context-builder.js";
import { InvalidRouteDecisionError } from "../domain/errors.js";
import type {
  ProductionRoute,
  ReasoningStrategy,
  StrategyResult,
  TraceEvent,
} from "../domain/types.js";
import type { CriticFn } from "../strategies/reflect.js";

import {
  createProductionGraph,
  parseRouteDecision,
  ROUTER_SYSTEM_PROMPT,
  routeDecisionSchema,
  type RouterFn,
} from "./production-graph.js";

interface FakeStrategy extends ReasoningStrategy {
  calls: string[];
}

function fakeStrategy(options: {
  name: string;
  answer?: string;
  llmCalls?: number;
  promptTokens?: number;
}): FakeStrategy {
  const calls: string[] = [];
  return {
    name: options.name,
    calls,
    async run(input: string): Promise<StrategyResult> {
      calls.push(input);
      const answer = options.answer ?? `${options.name}:${input}`;
      return {
        answer,
        trace: [
          { type: "observation", content: `obs:${options.name}` },
          { type: "answer", content: answer },
        ],
        metrics: {
          llmCalls: options.llmCalls ?? 1,
          latencyMs: 4,
          promptTokens: options.promptTokens ?? 0,
        },
      };
    },
  };
}

function fakeRouter(
  route: ProductionRoute,
  reason: string,
  promptTokens = 0,
): RouterFn & { calls: string[] } {
  const calls: string[] = [];
  const router: RouterFn & { calls: string[] } = async (input: string) => {
    calls.push(input);
    return { route, reason, promptTokens };
  };
  router.calls = calls;
  return router;
}

function graphWith(options?: {
  router?: RouterFn;
  critic?: CriticFn;
}) {
  const react = fakeStrategy({ name: "react", answer: "from-react", llmCalls: 1 });
  const plan = fakeStrategy({
    name: "plan-and-execute",
    answer: "from-plan",
    llmCalls: 2,
  });
  const router = options?.router ?? fakeRouter("react", "consulta pontual");
  const graph = createProductionGraph({
    strategies: { react, "plan-and-execute": plan },
    router,
    reflectionOpts: options?.critic ? { critic: options.critic } : undefined,
  });
  return { graph, react, plan, router };
}

test("US1: omitted strategy runs context, router, and only the chosen strategy", async () => {
  const { graph, react, plan, router } = graphWith({
    router: fakeRouter("react", "consulta pontual"),
  });
  const result = await graph.run({ message: "liste alertas ativos" });
  assert.equal(result.answer, "from-react");
  assert.equal(typeof result.metrics.llmCalls, "number");
  assert.equal(typeof result.metrics.latencyMs, "number");
  assert.deepEqual(react.calls.length, 1);
  assert.deepEqual(plan.calls, []);
  assert.equal((router as RouterFn & { calls: string[] }).calls.length, 1);
});

test("US1: router can choose each of the three routes exclusively", async () => {
  for (const route of ["react", "plan-and-execute", "reflect"] as const) {
    const react = fakeStrategy({ name: "react", answer: "from-react" });
    const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
    const graph = createProductionGraph({
      strategies: { react, "plan-and-execute": plan },
      router: fakeRouter(route, `escolhe ${route}`),
      reflectionOpts: {
        critic: async () => ({ approved: true, feedback: "ok" }),
      },
    });
    const result = await graph.run({ message: "pedido" });
    if (route === "plan-and-execute") {
      assert.equal(result.answer, "from-plan");
      assert.deepEqual(plan.calls.length, 1);
      assert.deepEqual(react.calls, []);
    } else {
      assert.equal(result.answer, "from-react");
      assert.deepEqual(react.calls.length, 1);
      assert.deepEqual(plan.calls, []);
    }
  }
});

test("US1: context node delivers buildContext input to the chosen strategy", async () => {
  const { graph, react } = graphWith();
  const memories = [
    {
      id: "m1",
      userId: "u1",
      fact: "checkout usa timeout 2s",
      score: 0.9,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  ];
  const window = [
    {
      conversationId: "c1",
      role: "user" as const,
      content: "status anterior",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  ];
  await graph.run({
    message: "liste alertas",
    memories,
    summary: "freeze ate dia 15",
    window,
  });
  const expected = buildContext({
    memories,
    summary: "freeze ate dia 15",
    window,
    message: "liste alertas",
  });
  assert.deepEqual(react.calls, [expected.input]);
});

test("US2: successful run emits one route event with route, reason, and node router", async () => {
  const { graph } = graphWith({
    router: fakeRouter("react", "consulta pontual de alertas"),
  });
  const result = await graph.run({ message: "liste alertas" });
  const routeEvents = result.trace.filter((event) => event.type === "route");
  assert.equal(routeEvents.length, 1);
  assert.equal(routeEvents[0]?.node, "router");
  assert.equal(routeEvents[0]?.route, "react");
  assert.equal(routeEvents[0]?.reason, "consulta pontual de alertas");
  assert.equal(routeEvents[0]?.override, false);
  assert.equal(
    routeEvents[0]?.content,
    "react — consulta pontual de alertas",
  );
});

test("US2: every trace event carries the producing node", async () => {
  const { graph } = graphWith({
    router: fakeRouter("plan-and-execute", "varios passos"),
  });
  const result = await graph.run({ message: "abra tres incidentes" });
  assert.ok(result.trace.length > 0);
  for (const event of result.trace) {
    assert.ok(event.node);
  }
  assert.equal(result.trace[0]?.node, "router");
  assert.equal(
    result.trace.filter((event) => event.type !== "route").every((event) => event.node === "plan-and-execute"),
    true,
  );
});

test("US3: strategy override skips the router and marks the route event", async () => {
  const router = fakeRouter("react", "nao deve decidir");
  const { graph, react, plan } = graphWith({ router });
  const result = await graph.run({
    message: "abra incidente",
    strategy: "plan-and-execute",
  });
  assert.equal(result.answer, "from-plan");
  assert.deepEqual(plan.calls.length, 1);
  assert.deepEqual(react.calls, []);
  assert.deepEqual(router.calls, []);
  const routeEvent = result.trace.find((event) => event.type === "route");
  assert.equal(routeEvent?.override, true);
  assert.equal(routeEvent?.route, "plan-and-execute");
  assert.equal(routeEvent?.reason, "override do cliente");
  assert.equal(result.metrics.llmCalls, 2);
});

test("US4: routeDecisionSchema accepts the three routes and rejects invalid output", () => {
  assert.deepEqual(parseRouteDecision({ route: "react", reason: "consulta" }), {
    route: "react",
    reason: "consulta",
  });
  assert.equal(routeDecisionSchema.safeParse({ route: "plan-and-execute", reason: "passos" }).success, true);
  assert.equal(routeDecisionSchema.safeParse({ route: "reflect", reason: "conferir" }).success, true);
  assert.throws(
    () => parseRouteDecision({ route: "arena", reason: "x" }),
    InvalidRouteDecisionError,
  );
  assert.throws(
    () => parseRouteDecision({ route: "react", reason: "   " }),
    InvalidRouteDecisionError,
  );
});

test("US4: router system prompt contains the three route table rows", () => {
  assert.match(ROUTER_SYSTEM_PROMPT, /Consulta ou ação única/);
  assert.match(ROUTER_SYSTEM_PROMPT, /react/);
  assert.match(ROUTER_SYSTEM_PROMPT, /Vários passos ou ordem explícita/);
  assert.match(ROUTER_SYSTEM_PROMPT, /plan-and-execute/);
  assert.match(ROUTER_SYSTEM_PROMPT, /Alto impacto, ação destrutiva ou conferência da resposta/);
  assert.match(ROUTER_SYSTEM_PROMPT, /reflect/);
});

test("US4: router receives assembled input and reason lands on the route event", async () => {
  const router = fakeRouter("reflect", "pedido destrutivo");
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  const graph = createProductionGraph({
    strategies: { react, "plan-and-execute": plan },
    router,
    reflectionOpts: {
      critic: async () => ({ approved: true, feedback: "ok" }),
    },
  });
  const result = await graph.run({ message: "resolva o incidente" });
  const expected = buildContext({ message: "resolva o incidente" });
  assert.deepEqual(router.calls, [expected.input]);
  const routeEvent = result.trace.find((event) => event.type === "route") as TraceEvent;
  assert.equal(routeEvent.route, "reflect");
  assert.equal(routeEvent.reason, "pedido destrutivo");
  assert.equal(result.trace.some((event) => event.node === "reflect"), true);
});

test("US4: invalid router output throws InvalidRouteDecisionError and runs no strategy", async () => {
  const react = fakeStrategy({ name: "react" });
  const plan = fakeStrategy({ name: "plan-and-execute" });
  const graph = createProductionGraph({
    strategies: { react, "plan-and-execute": plan },
    router: async () => ({ route: "nope" as ProductionRoute, reason: "" }),
  });
  await assert.rejects(() => graph.run({ message: "oi" }), InvalidRouteDecisionError);
  assert.deepEqual(react.calls, []);
  assert.deepEqual(plan.calls, []);
});

test("US4: automatic route adds router llmCalls and promptTokens", async () => {
  const { graph } = graphWith({
    router: fakeRouter("react", "consulta", 7),
  });
  const result = await graph.run({ message: "liste alertas" });
  assert.equal(result.metrics.llmCalls, 2);
  assert.equal(result.metrics.promptTokens, 7);
});

test("020 US4: router table includes team and the team node runs", async () => {
  assert.match(ROUTER_SYSTEM_PROMPT, /Equipe: análise E plano E execução por papéis distintos/);
  assert.match(ROUTER_SYSTEM_PROMPT, /team/);
  assert.equal(routeDecisionSchema.safeParse({ route: "team", reason: "coordenar" }).success, true);

  const team = fakeStrategy({ name: "team", answer: "from-team", llmCalls: 3 });
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  const graph = createProductionGraph({
    strategies: { react, "plan-and-execute": plan },
    router: fakeRouter("team", "coordenacao de papeis"),
    team,
  });
  const result = await graph.run({ message: "analise e execute" });
  assert.equal(result.answer, "from-team");
  assert.deepEqual(team.calls.length, 1);
  assert.deepEqual(react.calls, []);
  const routeEvent = result.trace.find((event) => event.type === "route");
  assert.equal(routeEvent?.route, "team");
  assert.equal(
    result.trace.filter((event) => event.type !== "route").every((event) => event.node === "team"),
    true,
  );
});

test("020 US4: reflect true does not wrap the team route", async () => {
  let criticCalls = 0;
  const team = fakeStrategy({ name: "team", answer: "from-team" });
  const react = fakeStrategy({ name: "react", answer: "from-react" });
  const plan = fakeStrategy({ name: "plan-and-execute", answer: "from-plan" });
  const graph = createProductionGraph({
    strategies: { react, "plan-and-execute": plan },
    router: fakeRouter("react", "unused"),
    team,
    reflectionOpts: {
      critic: async () => {
        criticCalls += 1;
        return { approved: true, feedback: "ok" };
      },
    },
  });
  const result = await graph.run({
    message: "coordene",
    strategy: "team",
    reflect: true,
  });
  assert.equal(result.answer, "from-team");
  assert.equal(criticCalls, 0);
  assert.equal(result.trace.find((event) => event.type === "route")?.route, "team");
});
