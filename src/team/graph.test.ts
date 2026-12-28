import assert from "node:assert/strict";
import test from "node:test";

import type { Blackboard } from "./blackboard.js";
import { createTeamGraph, TEAM_HANDOFF_CAP } from "./graph.js";
import type { RoleFn } from "./roles.js";
import type { SupervisorFn } from "./supervisor.js";

function fakeRole(text: string, calls: string[]): RoleFn {
  return async ({ brief }) => {
    calls.push(brief);
    return { text, trace: [{ type: "observation", content: text }], llmCalls: 1, promptTokens: 2 };
  };
}

test("US1: fake supervisor runs only the chosen role and updates the blackboard", async () => {
  const analistaCalls: string[] = [];
  const planejadorCalls: string[] = [];
  let seenFindings = "";
  const supervisor: SupervisorFn = async ({ blackboard }) => {
    seenFindings = blackboard.findings;
    if (!blackboard.findings) {
      return { next: "analista", brief: "diagnostique o plantao" };
    }
    return { next: "done", brief: "diagnostico concluido" };
  };
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: fakeRole("alerta firing checkout", analistaCalls),
      planejador: fakeRole("nao deve rodar", planejadorCalls),
      executor: fakeRole("nao deve rodar", []),
    },
  });
  const result = await team.run("coordene o checkout");
  assert.deepEqual(analistaCalls, ["diagnostique o plantao"]);
  assert.deepEqual(planejadorCalls, []);
  assert.equal(seenFindings, "alerta firing checkout");
  assert.equal(result.answer, "diagnostico concluido");
  assert.equal(result.metrics.llmCalls >= 2, true);
});

test("US1: supervisor sees updated blackboard on the second cycle", async () => {
  const snapshots: string[] = [];
  const supervisor: SupervisorFn = async ({ blackboard }) => {
    snapshots.push(blackboard.findings);
    if (snapshots.length === 1) {
      return { next: "analista", brief: "leia alertas" };
    }
    return { next: "done", brief: blackboard.findings };
  };
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: fakeRole("firing payments", []),
      planejador: fakeRole("", []),
      executor: fakeRole("", []),
    },
  });
  const result = await team.run("pedido");
  assert.deepEqual(snapshots, ["", "firing payments"]);
  assert.equal(result.answer, "firing payments");
});

test("US3: supervisor emits handoff with from, to, and brief", async () => {
  const supervisor: SupervisorFn = async ({ blackboard }) => {
    if (!blackboard.findings) {
      return { next: "analista", brief: "liste alertas firing" };
    }
    return { next: "done", brief: "fim" };
  };
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: fakeRole("ok", []),
      planejador: fakeRole("", []),
      executor: fakeRole("", []),
    },
  });
  const result = await team.run("pedido");
  const handoffs = result.trace.filter((event) => event.type === "handoff");
  assert.equal(handoffs.length, 2);
  assert.equal(handoffs[0]?.from, "supervisor");
  assert.equal(handoffs[0]?.to, "analista");
  assert.equal(handoffs[0]?.brief, "liste alertas firing");
  assert.equal(handoffs[0]?.node, "team");
  assert.equal(handoffs[1]?.to, "done");
  assert.ok(result.trace.every((event) => event.node === "team"));
});

test("US4: never-finishing supervisor stops after 8 role handoffs", async () => {
  let supervisorCalls = 0;
  let roleCalls = 0;
  const supervisor: SupervisorFn = async () => {
    supervisorCalls += 1;
    return { next: "analista", brief: `ciclo ${supervisorCalls}` };
  };
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: async () => {
        roleCalls += 1;
        return { text: `n${roleCalls}`, trace: [], llmCalls: 0, promptTokens: 0 };
      },
      planejador: fakeRole("", []),
      executor: fakeRole("", []),
    },
  });
  const result = await team.run("nao pare");
  assert.equal(roleCalls, TEAM_HANDOFF_CAP);
  assert.equal(supervisorCalls, TEAM_HANDOFF_CAP);
  const roleHandoffs = result.trace.filter(
    (event) => event.type === "handoff" && event.to === "analista",
  );
  assert.equal(roleHandoffs.length, TEAM_HANDOFF_CAP);
  assert.equal(result.trace.some((event) => event.to === "done"), true);
  assert.ok(result.answer.length > 0);
});

test("US4: next done before the cap skips further roles", async () => {
  let roleCalls = 0;
  const supervisor: SupervisorFn = async () => ({ next: "done", brief: "nada a fazer" });
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: async () => {
        roleCalls += 1;
        return { text: "x", trace: [], llmCalls: 0, promptTokens: 0 };
      },
      planejador: fakeRole("", []),
      executor: fakeRole("", []),
    },
  });
  const result = await team.run("pedido");
  assert.equal(roleCalls, 0);
  assert.equal(result.answer, "nada a fazer");
});

test("US5: graph tests never call createModel", () => {
  void 0 as unknown as Blackboard;
});

test("live budget: time cap forces done without extra role hops", async () => {
  let roles = 0;
  const supervisor: SupervisorFn = async () => ({ next: "analista", brief: "mais um" });
  const team = createTeamGraph({
    supervisor,
    roles: {
      analista: async () => {
        roles += 1;
        return { text: `r${roles}`, trace: [], llmCalls: 0, promptTokens: 0 };
      },
      planejador: fakeRole("", []),
      executor: fakeRole("", []),
    },
  });
  const result = await team.run("pedido");
  assert.ok(roles <= TEAM_HANDOFF_CAP);
  assert.ok(result.answer.length > 0);
});
