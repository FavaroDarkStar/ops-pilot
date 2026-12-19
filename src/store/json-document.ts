import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Alert, Incident, Service } from "../domain/types.js";

export interface JsonIncident {
  id: string;
  title: string;
  service: string;
  severity: Incident["severity"];
  status: Incident["status"];
  createdAt: string;
  resolvedAt: string | null;
}

export interface OpsPilotDocument {
  services: Service[];
  alerts: Alert[];
  incidents: JsonIncident[];
}

export const SEED_JSON_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../data/seed.json",
);

export const RUNTIME_JSON_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../data/opspilot.json",
);

export function emptyDocument(): OpsPilotDocument {
  return { services: [], alerts: [], incidents: [] };
}

export function incidentToJson(incident: Incident): JsonIncident {
  return {
    ...incident,
    createdAt: incident.createdAt.toISOString(),
    resolvedAt: incident.resolvedAt ? incident.resolvedAt.toISOString() : null,
  };
}

export function incidentFromJson(row: JsonIncident): Incident {
  return {
    ...row,
    createdAt: new Date(row.createdAt),
    resolvedAt: row.resolvedAt ? new Date(row.resolvedAt) : null,
  };
}

export async function readDocument(path: string): Promise<OpsPilotDocument> {
  const raw = await readFile(path, "utf8");
  const parsed = JSON.parse(raw) as OpsPilotDocument;
  return {
    services: parsed.services ?? [],
    alerts: parsed.alerts ?? [],
    incidents: parsed.incidents ?? [],
  };
}
