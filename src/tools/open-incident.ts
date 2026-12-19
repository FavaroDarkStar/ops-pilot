import { tool } from "@langchain/core/tools";
import { z } from "zod";

import type { IStore } from "../store/store.js";

export function createOpenIncidentTool(store: IStore) {
  return tool(
    async ({ title, service, severity }) => {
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
      name: "open_incident",
      description: "Abre um incidente operacional para um serviço.",
      schema: z.object({
        title: z.string().min(1).describe("Short descriptive title for the incident"),
        service: z.string().min(1).describe("Name of the affected service"),
        severity: z
          .enum(["critical", "high", "medium", "low"])
          .describe("Severity level of the incident"),
      }),
    },
  );
}
