import { tool } from "@langchain/core/tools";
import { z } from "zod";

import { IncidentNotFoundError } from "../domain/errors.js";
import type { IStore } from "../store/store.js";

export function createResolveIncidentTool(store: IStore) {
  return tool(
    async ({ id }) => {
      try {
        const incident = await store.resolveIncident(id);
        return [
          `Incident ${incident.id} has been resolved.`,
          `Service: ${incident.service}`,
          `Resolved at: ${incident.resolvedAt?.toISOString() ?? ""}`,
        ].join("\n");
      } catch (error) {
        if (error instanceof IncidentNotFoundError) {
          return `Error: ${error.message}`;
        }
        throw error;
      }
    },
    {
      name: "resolve_incident",
      description: "Resolve um incidente existente pelo identificador.",
      schema: z.object({
        id: z
          .string()
          .min(1)
          .describe("The incident identifier to resolve (e.g., inc-1722103456789-a3f2)"),
      }),
    },
  );
}
