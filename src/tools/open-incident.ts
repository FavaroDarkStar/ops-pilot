import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { OpsStore } from "../store/store.js";
import type { ToolApprovalGate } from "./tool-approval-gate.js";

export const OPEN_INCIDENT_TOOL_NAME = "open_incident";

export const OPEN_INCIDENT_TOOL_DESCRIPTION =
  "Abre um incidente operacional para um serviço. Use depois de identificar um problema que exige registro formal, por exemplo um alerta crítico em investigação. Não use só para olhar alertas, e não use se o incidente já existe (nesse caso list_incidents ou resolve_incident).";

export const openIncidentSchema = z.object({
  title: z.string().min(1).describe("Título curto do incidente"),
  service: z
    .string()
    .min(1)
    .describe("Nome exato do serviço afetado (ex.: payments, checkout, auth)"),
  severity: z
    .enum(["critical", "high", "medium", "low"])
    .describe(
      "Severidade: critical|high|medium|low (sev1=critical, sev2=high, sev3=medium, sev4=low)",
    ),
});

export function createOpenIncidentTool(
  store: OpsStore,
  gate?: ToolApprovalGate,
) {
  return tool(
    async ({ title, service, severity }) => {
      if (gate) {
        await gate.beforeMutate(OPEN_INCIDENT_TOOL_NAME, {
          title,
          service,
          severity,
        });
      }
      const incident = await store.createIncident({ title, service, severity });
      return [
        `Incident created successfully. ID: ${incident.id}`,
        `Title: ${incident.title}`,
        `Service: ${incident.service}`,
        `Severity: ${incident.severity}`,
        `Status: ${incident.status}`,
      ].join("\n");
    },
    {
      name: OPEN_INCIDENT_TOOL_NAME,
      description: OPEN_INCIDENT_TOOL_DESCRIPTION,
      schema: openIncidentSchema,
    },
  );
}
