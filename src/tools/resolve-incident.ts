import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { IncidentNotFoundError } from "../domain/errors.js";
import type { OpsStore } from "../store/store.js";
import type { ToolApprovalGate } from "./tool-approval-gate.js";

export const RESOLVE_INCIDENT_TOOL_NAME = "resolve_incident";

export const RESOLVE_INCIDENT_TOOL_DESCRIPTION =
  "Resolve um incidente existente pelo identificador. Use quando a mitigação estiver concluída e o incidente deve fechar. Não use para criar um incidente novo nem para listar o estado do plantão.";

export const resolveIncidentSchema = z.object({
  id: z
    .string()
    .min(1)
    .describe("ID do incidente (ex.: inc-1722103456789-a3f2)"),
  summary: z
    .string()
    .min(1)
    .optional()
    .describe("Resumo opcional da resolução (o que foi feito)"),
});

export function createResolveIncidentTool(
  store: OpsStore,
  gate?: ToolApprovalGate,
) {
  return tool(
    async ({ id, summary }) => {
      if (gate) {
        await gate.beforeMutate(RESOLVE_INCIDENT_TOOL_NAME, { id, summary });
      }
      try {
        const incident = await store.resolveIncident(id, summary);
        return [
          `Incident ${incident.id} has been resolved.`,
          `Service: ${incident.service}`,
          `Resolved at: ${incident.resolvedAt?.toISOString() ?? ""}`,
          `Summary: ${incident.summary ?? ""}`,
        ].join("\n");
      } catch (error) {
        if (error instanceof IncidentNotFoundError) {
          return `Error: ${error.message}`;
        }
        throw error;
      }
    },
    {
      name: RESOLVE_INCIDENT_TOOL_NAME,
      description: RESOLVE_INCIDENT_TOOL_DESCRIPTION,
      schema: resolveIncidentSchema,
    },
  );
}
