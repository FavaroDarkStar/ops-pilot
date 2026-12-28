import assert from "node:assert/strict";
import test from "node:test";

import { ApprovalPendingError } from "../domain/errors.js";
import { runWithApprovalTurnContext } from "../domain/approval-context.js";
import { MemoryStore } from "../store/in-memory-store.js";
import { MemoryPendingApprovalStore } from "../store/pending-approval-store.js";
import { createTools } from "../tools/index.js";
import { OPEN_INCIDENT_TOOL_NAME } from "../tools/open-incident.js";
import { RESOLVE_INCIDENT_TOOL_NAME } from "../tools/resolve-incident.js";

import {
  ANALYST_PROMPT,
  selectAnalystTools,
  selectExecutorTools,
  selectPlannerTools,
} from "./roles.js";

test("US2: analyst prompt is factual and forbids proposals", () => {
  assert.match(ANALYST_PROMPT, /ANALISTA/);
  assert.match(ANALYST_PROMPT, /NÃO proponha soluções/i);
  assert.match(ANALYST_PROMPT, /NÃO abra nem resolva/i);
  assert.match(ANALYST_PROMPT, /cético|cetico/i);
});

test("US2: analyst tools are read-only", () => {
  const store = new MemoryStore();
  const approvals = new MemoryPendingApprovalStore();
  const tools = createTools(store, { approvals });
  const names = selectAnalystTools(tools).map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    "check_provider_status",
    "consultar_runbook",
    "list_alerts",
    "list_incidents",
  ]);
  assert.equal(names.includes(OPEN_INCIDENT_TOOL_NAME), false);
  assert.equal(names.includes(RESOLVE_INCIDENT_TOOL_NAME), false);
});

test("US2: planner has no tools", () => {
  assert.deepEqual(selectPlannerTools(), []);
});

test("US2: executor mutating tool throws ApprovalPendingError when gate is active", async () => {
  const store = new MemoryStore();
  await store.upsertService({ name: "payments", tier: "critical" });
  const approvals = new MemoryPendingApprovalStore();
  const tools = createTools(store, { approvals });
  const executorTools = selectExecutorTools(tools);
  const open = executorTools.find((tool) => tool.name === OPEN_INCIDENT_TOOL_NAME);
  assert.ok(open);
  await runWithApprovalTurnContext(
    {
      requestId: "req-1",
      message: "abra incidente",
      conversationId: "conv-1",
    },
    async () => {
      await assert.rejects(
        () =>
          open.invoke({
            title: "checkout lento",
            service: "payments",
            severity: "high",
          }),
        ApprovalPendingError,
      );
    },
  );
  const incidents = await store.getIncidents("open");
  assert.equal(incidents.length, 0);
});
