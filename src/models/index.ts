import type { Sequelize } from "sequelize";

import { initAlertModel } from "./alert.js";
import { initIncidentModel } from "./incident.js";
import { initServiceModel } from "./service.js";

let initialized = false;

export function initModels(sequelize: Sequelize): void {
  if (initialized) {
    return;
  }
  initServiceModel(sequelize);
  initAlertModel(sequelize);
  initIncidentModel(sequelize);
  initialized = true;
}
