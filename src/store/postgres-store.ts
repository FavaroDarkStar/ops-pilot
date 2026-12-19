import { randomBytes } from "node:crypto";

import type { Sequelize } from "sequelize";

import { IncidentNotFoundError } from "../domain/errors.js";
import type { Alert, AlertStatus, Incident, Service, Severity } from "../domain/types.js";
import { AlertModel } from "../models/alert.js";
import { IncidentModel } from "../models/incident.js";
import { initModels } from "../models/index.js";
import { ServiceModel } from "../models/service.js";

import type { IStore } from "./store.js";

function toAlert(row: AlertModel): Alert {
  return {
    id: row.id,
    service: row.service,
    description: row.description,
    severity: row.severity as Severity,
    status: row.status as AlertStatus,
  };
}

function toIncident(row: IncidentModel): Incident {
  return {
    id: row.id,
    title: row.title,
    service: row.service,
    severity: row.severity as Severity,
    status: row.status as Incident["status"],
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt,
  };
}

export class PostgresStore implements IStore {
  constructor(sequelize: Sequelize) {
    initModels(sequelize);
  }

  async upsertService(service: Service): Promise<void> {
    await ServiceModel.upsert({ name: service.name });
  }

  async upsertAlert(alert: Alert): Promise<void> {
    await AlertModel.upsert({
      id: alert.id,
      service: alert.service,
      description: alert.description,
      severity: alert.severity,
      status: alert.status,
    });
  }

  async getAlerts(status?: AlertStatus): Promise<Alert[]> {
    const rows = await AlertModel.findAll({
      where: status ? { status } : undefined,
      order: [["id", "ASC"]],
    });
    return rows.map(toAlert);
  }

  async getIncidents(): Promise<Incident[]> {
    const rows = await IncidentModel.findAll({ order: [["createdAt", "ASC"]] });
    return rows.map(toIncident);
  }

  async createIncident(data: {
    title: string;
    service: string;
    severity: Severity;
  }): Promise<Incident> {
    const created = await IncidentModel.create({
      id: `inc-${Date.now()}-${randomBytes(2).toString("hex")}`,
      title: data.title,
      service: data.service,
      severity: data.severity,
      status: "open",
      createdAt: new Date(),
      resolvedAt: null,
    });
    return toIncident(created);
  }

  async resolveIncident(id: string): Promise<Incident> {
    const row = await IncidentModel.findByPk(id);
    if (!row) {
      throw new IncidentNotFoundError(id);
    }
    row.status = "resolved";
    row.resolvedAt = new Date();
    await row.save();
    return toIncident(row);
  }
}
