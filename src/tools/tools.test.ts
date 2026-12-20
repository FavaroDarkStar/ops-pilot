import assert from "node:assert/strict";
import test from "node:test";

import { toJsonSchema } from "@langchain/core/utils/json_schema";

import { seedStore } from "../store/seed.js";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";

import { createConsultarRunbookTool } from "./consultar-runbook.js";
import { createListAlertsTool } from "./list-alerts.js";
import { createListIncidentsTool } from "./list-incidents.js";
import { createOpenIncidentTool } from "./open-incident.js";
import { createResolveIncidentTool } from "./resolve-incident.js";
import { createTools } from "./index.js";

async function withSeededStore(
  run: (store: SqliteOpsStore) => Promise<void>,
): Promise<void> {
  const store = new SqliteOpsStore(":memory:");
  try {
    await seedStore(store);
    await run(store);
  } finally {
    store.close();
  }
}

test("list_incidents defaults to open and filters resolved / all", async () => {
  await withSeededStore(async (store) => {
    const openIncident = await store.createIncident({
      title: "aberto",
      service: "payments",
      severity: "critical",
    });
    const resolvedIncident = await store.createIncident({
      title: "fechado",
      service: "auth",
      severity: "high",
    });
    await store.resolveIncident(resolvedIncident.id, "ok");

    const tool = createListIncidentsTool(store);
    const defaulted = String(await tool.invoke({}));
    const open = String(await tool.invoke({ status: "open" }));
    const resolved = String(await tool.invoke({ status: "resolved" }));
    const all = String(await tool.invoke({ status: "all" }));

    assert.match(defaulted, new RegExp(openIncident.id));
    assert.doesNotMatch(defaulted, new RegExp(resolvedIncident.id));
    assert.match(open, new RegExp(openIncident.id));
    assert.match(resolved, new RegExp(resolvedIncident.id));
    assert.match(all, new RegExp(openIncident.id));
    assert.match(all, new RegExp(resolvedIncident.id));
  });
});

test("consultar_runbook returns payments content and Error on miss", async () => {
  await withSeededStore(async (store) => {
    const tool = createConsultarRunbookTool(store);
    const hit = String(await tool.invoke({ service: "payments" }));
    const miss = String(await tool.invoke({ service: "inventory" }));

    assert.match(hit, /PSP|payments|charge/i);
    assert.equal(miss, "Error: Runbook not found: inventory");
  });
});

test("existing tools work on :memory: SQLite", async () => {
  await withSeededStore(async (store) => {
    const listAlerts = createListAlertsTool(store);
    const openIncident = createOpenIncidentTool(store);
    const resolveIncident = createResolveIncidentTool(store);

    const firing = String(await listAlerts.invoke({ status: "firing" }));
    assert.match(firing, /alert-001/);
    assert.match(firing, /payments/);

    const created = String(
      await openIncident.invoke({
        title: "Erro no checkout",
        service: "checkout",
        severity: "high",
      }),
    );
    const idMatch = created.match(/inc-\d+-[0-9a-f]+/);
    assert.ok(idMatch);

    const resolved = String(
      await resolveIncident.invoke({ id: idMatch[0], summary: "reiniciado" }),
    );
    assert.match(resolved, new RegExp(idMatch[0]));
    const stored = (await store.getIncidents("resolved")).find(
      (incident) => incident.id === idMatch[0],
    );
    assert.equal(stored?.summary, "reiniciado");
  });
});

test("list_incidents rejects invalid status at the zod boundary", async () => {
  await withSeededStore(async (store) => {
    const tool = createListIncidentsTool(store);
    await assert.rejects(() => tool.invoke({ status: "closed" } as never));
  });
});

test("tool schemas convert to JSON Schema for the agent", async () => {
  await withSeededStore(async (store) => {
    for (const item of createTools(store)) {
      assert.doesNotThrow(() => toJsonSchema(item.schema));
    }
  });
});

test("createTools registers six tools in contract order", async () => {
  await withSeededStore(async (store) => {
    const names = createTools(store).map((tool) => tool.name);
    assert.deepEqual(names, [
      "list_alerts",
      "open_incident",
      "resolve_incident",
      "list_incidents",
      "consultar_runbook",
      "check_provider_status",
    ]);
  });
});
