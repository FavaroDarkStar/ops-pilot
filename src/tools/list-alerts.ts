import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { OpsStore } from "../store/store.js";

export function createListAlertsTool(store: OpsStore) {
  return tool(
    async ({ status }) => {
      const alerts = await store.getAlerts(status);
      if (alerts.length === 0) {
        return `No ${status} alerts found.`;
      }
      const lines = alerts.map(
        (alert) =>
          `- [${alert.id}] ${alert.service} | ${alert.severity} | ${alert.description}`,
      );
      return `Found ${alerts.length} ${status} alert(s):\n${lines.join("\n")}`;
    },
    {
      name: "list_alerts",
      description:
        "Lista os alertas de monitoramento filtrados por status. Use quando o plantonista perguntar o que está disparando, o estado dos serviços ou o inventário de alertas. Não use para incidentes formais (use list_incidents) nem para procedimentos operacionais (use consultar_runbook).",
      schema: z.object({
        status: z
          .enum(["firing", "resolved"])
          .describe('Filtro: "firing" (ativos) ou "resolved" (encerrados).'),
      }),
    },
  );
}
