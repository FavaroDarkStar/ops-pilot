import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { IStore } from "../store/store.js";

export function createListAlertsTool(store: IStore) {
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
        "Lista os alertas de monitoramento. Use quando o plantonista perguntar o que está disparando, o estado dos serviços ou 'como está o plantão'. status: firing | resolved",
      schema: z.object({
        status: z
          .enum(["firing", "resolved"])
          .describe(
            'Filter alerts by status. Use "firing" for active alerts, "resolved" for cleared alerts.',
          ),
      }),
    },
  );
}
