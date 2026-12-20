import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { RunbookNotFoundError } from "../domain/errors.js";
import type { OpsStore } from "../store/store.js";

export function createConsultarRunbookTool(store: OpsStore) {
  return tool(
    async ({ service }) => {
      try {
        const runbook = await store.getRunbook(service);
        return runbook.content;
      } catch (error) {
        if (error instanceof RunbookNotFoundError) {
          return `Error: ${error.message}`;
        }
        throw error;
      }
    },
    {
      name: "consultar_runbook",
      description:
        "Consulta o runbook operacional de um serviço. Use quando precisar dos passos de checkout, payments ou auth. Não invente procedimento se não houver runbook, e não use esta tool no lugar de abrir ou resolver um incidente.",
      schema: z.object({
        service: z
          .string()
          .min(1)
          .describe("Nome do serviço cujo runbook será consultado"),
      }),
    },
  );
}
