import type { IStore } from "../store/store.js";

import { createListAlertsTool } from "./list-alerts.js";
import { createOpenIncidentTool } from "./open-incident.js";
import { createResolveIncidentTool } from "./resolve-incident.js";

export { createListAlertsTool } from "./list-alerts.js";
export { createOpenIncidentTool } from "./open-incident.js";
export { createResolveIncidentTool } from "./resolve-incident.js";

export function createTools(store: IStore) {
  return [
    createListAlertsTool(store),
    createOpenIncidentTool(store),
    createResolveIncidentTool(store),
  ];
}
