import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { seedStore } from "../store/seed.js";
import { SqliteOpsStore } from "../store/sqlite-ops-store.js";
import type { OpsStore } from "../store/store.js";
import {
  createListAlertsTool,
  LIST_ALERTS_TOOL_DESCRIPTION,
  LIST_ALERTS_TOOL_NAME,
  listAlertsSchema,
} from "../tools/list-alerts.js";
import {
  createOpenIncidentTool,
  OPEN_INCIDENT_TOOL_DESCRIPTION,
  OPEN_INCIDENT_TOOL_NAME,
  openIncidentSchema,
} from "../tools/open-incident.js";
import {
  createResolveIncidentTool,
  RESOLVE_INCIDENT_TOOL_DESCRIPTION,
  RESOLVE_INCIDENT_TOOL_NAME,
  resolveIncidentSchema,
} from "../tools/resolve-incident.js";

export const MCP_SERVER_NAME = "opspilot";
export const MCP_SERVER_VERSION = "0.1.0";

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

export function createMcpServer(store: OpsStore): McpServer {
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  });

  const listAlerts = createListAlertsTool(store);
  const openIncident = createOpenIncidentTool(store);
  const resolveIncident = createResolveIncidentTool(store);

  server.registerTool(
    LIST_ALERTS_TOOL_NAME,
    {
      description: LIST_ALERTS_TOOL_DESCRIPTION,
      inputSchema: listAlertsSchema.shape,
    },
    async (args) => textResult(String(await listAlerts.invoke(args))),
  );

  server.registerTool(
    OPEN_INCIDENT_TOOL_NAME,
    {
      description: OPEN_INCIDENT_TOOL_DESCRIPTION,
      inputSchema: openIncidentSchema.shape,
    },
    async (args) => textResult(String(await openIncident.invoke(args))),
  );

  server.registerTool(
    RESOLVE_INCIDENT_TOOL_NAME,
    {
      description: RESOLVE_INCIDENT_TOOL_DESCRIPTION,
      inputSchema: resolveIncidentSchema.shape,
    },
    async (args) => textResult(String(await resolveIncident.invoke(args))),
  );

  return server;
}

async function createStore(): Promise<SqliteOpsStore> {
  const store = new SqliteOpsStore(process.env.OPSPILOT_DB ?? "./data/opspilot.db");
  await seedStore(store);
  return store;
}

export async function main(): Promise<void> {
  const store = await createStore();
  const server = createMcpServer(store);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("OpsPilot MCP server: pronto (stdio)");
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === resolve(currentFile)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
