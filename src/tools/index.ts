import type { OpsStore } from "../store/store.js";

import { createCheckProviderStatusTool } from "./check-provider-status.js";
import { createConsultarRunbookTool } from "./consultar-runbook.js";
import { createListAlertsTool } from "./list-alerts.js";
import { createListIncidentsTool } from "./list-incidents.js";
import { createOpenIncidentTool } from "./open-incident.js";
import { createResolveIncidentTool } from "./resolve-incident.js";

export { createCheckProviderStatusTool } from "./check-provider-status.js";
export { createConsultarRunbookTool } from "./consultar-runbook.js";
export { createListAlertsTool } from "./list-alerts.js";
export { createListIncidentsTool } from "./list-incidents.js";
export { createOpenIncidentTool } from "./open-incident.js";
export { createResolveIncidentTool } from "./resolve-incident.js";

export function createTools(store: OpsStore) {
  return [
    createListAlertsTool(store),
    createOpenIncidentTool(store),
    createResolveIncidentTool(store),
    createListIncidentsTool(store),
    createConsultarRunbookTool(store),
    createCheckProviderStatusTool(),
  ];
}
