import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { seedStore } from "../store/seed.js";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";
import {
  LIST_ALERTS_TOOL_DESCRIPTION,
  LIST_ALERTS_TOOL_NAME,
} from "../tools/list-alerts.js";
import {
  OPEN_INCIDENT_TOOL_DESCRIPTION,
  OPEN_INCIDENT_TOOL_NAME,
} from "../tools/open-incident.js";
import {
  RESOLVE_INCIDENT_TOOL_DESCRIPTION,
  RESOLVE_INCIDENT_TOOL_NAME,
} from "../tools/resolve-incident.js";

import { createMcpServer } from "./server.js";

const MCP_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(MCP_DIR, "..", "..");

const EXPECTED_TOOLS = [
  {
    name: LIST_ALERTS_TOOL_NAME,
    description: LIST_ALERTS_TOOL_DESCRIPTION,
  },
  {
    name: OPEN_INCIDENT_TOOL_NAME,
    description: OPEN_INCIDENT_TOOL_DESCRIPTION,
  },
  {
    name: RESOLVE_INCIDENT_TOOL_NAME,
    description: RESOLVE_INCIDENT_TOOL_DESCRIPTION,
  },
] as const;

function textFromResult(result: unknown): string {
  assert.ok(result && typeof result === "object");
  const content = (result as { content?: unknown }).content;
  assert.ok(Array.isArray(content) && content.length > 0);
  const first = content[0] as { type?: string; text?: string };
  assert.equal(first.type, "text");
  assert.equal(typeof first.text, "string");
  return first.text ?? "";
}

function schemaProperties(schema: unknown): Record<string, unknown> {
  assert.ok(schema && typeof schema === "object");
  const properties = (schema as { properties?: unknown }).properties;
  assert.ok(properties && typeof properties === "object");
  return properties as Record<string, unknown>;
}

function schemaRequired(schema: unknown): string[] {
  assert.ok(schema && typeof schema === "object");
  const required = (schema as { required?: unknown }).required;
  assert.ok(Array.isArray(required));
  return required.map(String);
}

async function withMcpClient(
  run: (ctx: { client: Client; store: SqliteOpsStore }) => Promise<void>,
): Promise<void> {
  const store = new SqliteOpsStore(":memory:");
  const server = createMcpServer(store);
  const client = new Client({ name: "opspilot-test", version: "0.1.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  try {
    await seedStore(store);
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    await run({ client, store });
  } finally {
    await client.close();
    await server.close();
    store.close();
  }
}

test("MCP server lists the three on-call tools in contract order", async () => {
  await withMcpClient(async ({ client }) => {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name),
      EXPECTED_TOOLS.map((tool) => tool.name),
    );
  });
});

test("MCP tool descriptions match the shared LangChain constants", async () => {
  await withMcpClient(async ({ client }) => {
    const { tools } = await client.listTools();
    for (const expected of EXPECTED_TOOLS) {
      const listed = tools.find((tool) => tool.name === expected.name);
      assert.ok(listed);
      assert.equal(listed.description, expected.description);
    }
  });
});

test("MCP tool input schemas expose the shared required fields", async () => {
  await withMcpClient(async ({ client }) => {
    const { tools } = await client.listTools();

    const listAlerts = tools.find((tool) => tool.name === LIST_ALERTS_TOOL_NAME);
    assert.ok(listAlerts);
    assert.deepEqual(schemaRequired(listAlerts.inputSchema), ["status"]);
    assert.ok("status" in schemaProperties(listAlerts.inputSchema));

    const openIncident = tools.find((tool) => tool.name === OPEN_INCIDENT_TOOL_NAME);
    assert.ok(openIncident);
    assert.deepEqual(schemaRequired(openIncident.inputSchema).sort(), [
      "service",
      "severity",
      "title",
    ]);
    const openProps = schemaProperties(openIncident.inputSchema);
    assert.ok("title" in openProps);
    assert.ok("service" in openProps);
    assert.ok("severity" in openProps);

    const resolveIncident = tools.find(
      (tool) => tool.name === RESOLVE_INCIDENT_TOOL_NAME,
    );
    assert.ok(resolveIncident);
    assert.deepEqual(schemaRequired(resolveIncident.inputSchema), ["id"]);
    const resolveProps = schemaProperties(resolveIncident.inputSchema);
    assert.ok("id" in resolveProps);
    assert.ok("summary" in resolveProps);
  });
});

test("MCP server does not expose the remaining agent tools", async () => {
  await withMcpClient(async ({ client }) => {
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    assert.equal(names.includes("list_incidents"), false);
    assert.equal(names.includes("consultar_runbook"), false);
    assert.equal(names.includes("check_provider_status"), false);
  });
});

test("MCP list_alerts reads seeded firing alerts from the shared store", async () => {
  await withMcpClient(async ({ client }) => {
    const result = await client.callTool({
      name: LIST_ALERTS_TOOL_NAME,
      arguments: { status: "firing" },
    });
    const text = textFromResult(result);
    assert.match(text, /alert-001/);
    assert.match(text, /payments/);
  });
});

test("MCP open_incident persists on the shared store", async () => {
  await withMcpClient(async ({ client, store }) => {
    const result = await client.callTool({
      name: OPEN_INCIDENT_TOOL_NAME,
      arguments: {
        title: "Erro no checkout",
        service: "checkout",
        severity: "high",
      },
    });
    const text = textFromResult(result);
    const idMatch = text.match(/inc-\d+-[0-9a-f]+/);
    assert.ok(idMatch);

    const stored = (await store.getIncidents("open")).find(
      (incident) => incident.id === idMatch[0],
    );
    assert.equal(stored?.title, "Erro no checkout");
    assert.equal(stored?.service, "checkout");
    assert.equal(stored?.severity, "high");
  });
});

test("MCP resolve_incident updates the shared store", async () => {
  await withMcpClient(async ({ client, store }) => {
    const created = await store.createIncident({
      title: "falha auth",
      service: "auth",
      severity: "critical",
    });

    const result = await client.callTool({
      name: RESOLVE_INCIDENT_TOOL_NAME,
      arguments: { id: created.id, summary: "rollback" },
    });
    const text = textFromResult(result);
    assert.match(text, new RegExp(created.id));

    const stored = (await store.getIncidents("resolved")).find(
      (incident) => incident.id === created.id,
    );
    assert.equal(stored?.summary, "rollback");
  });
});

test("MCP list_alerts rejects invalid status before reading as success", async () => {
  await withMcpClient(async ({ client, store }) => {
    const before = await store.getAlerts();
    const result = await client.callTool({
      name: LIST_ALERTS_TOOL_NAME,
      arguments: { status: "closed" },
    });
    assert.equal(result.isError, true);
    assert.deepEqual(await store.getAlerts(), before);
  });
});

test("MCP open_incident rejects invalid payload without writing", async () => {
  await withMcpClient(async ({ client, store }) => {
    const before = await store.getIncidents();
    const result = await client.callTool({
      name: OPEN_INCIDENT_TOOL_NAME,
      arguments: { title: "", service: "checkout", severity: "urgent" },
    });
    assert.equal(result.isError, true);
    assert.deepEqual(await store.getIncidents(), before);
  });
});

test("MCP resolve_incident returns Error text for unknown id", async () => {
  await withMcpClient(async ({ client }) => {
    const result = await client.callTool({
      name: RESOLVE_INCIDENT_TOOL_NAME,
      arguments: { id: "inc-missing" },
    });
    const text = textFromResult(result);
    assert.match(text, /^Error:/);

    const listed = await client.listTools();
    assert.equal(listed.tools.length, 3);
  });
});

test("MCP server source has no console.log", async () => {
  const source = await readFile(join(MCP_DIR, "server.ts"), "utf8");
  assert.equal(source.includes("console.log"), false);
});

test("npm script mcp loads env and starts src/mcp/server.ts", async () => {
  const pkg = JSON.parse(await readFile(join(ROOT_DIR, "package.json"), "utf8")) as {
    scripts?: { mcp?: string };
  };
  assert.equal(pkg.scripts?.mcp, "tsx --env-file=.env src/mcp/server.ts");
});
