import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { OpsStore } from "../store/store.js";

export function createListIncidentsTool(store: OpsStore) {
  return tool(
    async ({ status }) => {
      const incidents =
        status === "all" ? await store.getIncidents() : await store.getIncidents(status);
      if (incidents.length === 0) {
        return `No ${status} incidents found.`;
      }
      const lines = incidents.map((incident) => {
        const summary = incident.summary ? ` | ${incident.summary}` : "";
        return `- [${incident.id}] ${incident.service} | ${incident.severity} | ${incident.status}${summary}`;
      });
      return `Found ${incidents.length} ${status} incident(s):\n${lines.join("\n")}`;
    },
    {
      name: "list_incidents",
      description:
        "Lista incidentes operacionais por status. Use para ver incidentes abertos, resolvidos ou todos durante o plantão. Não use para alertas crus (use list_alerts) nem para o texto de um runbook (use consultar_runbook).",
      schema: z.object({
        status: z
          .enum(["open", "resolved", "all"])
          .default("open")
          .describe('Filtro: "open" (default), "resolved", ou "all".'),
      }),
    },
  );
}
