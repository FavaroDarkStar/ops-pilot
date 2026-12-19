import { randomBytes } from "node:crypto";

import { IncidentNotFoundError } from "../domain/errors.js";
import type { Alert, AlertStatus, Incident, Service, Severity } from "../domain/types.js";

import {
  type OpsPilotDocument,
  incidentFromJson,
  readDocument,
} from "./json-document.js";
import type { IStore } from "./store.js";

export class MemoryStore implements IStore {
  private readonly services = new Map<string, Service>();
  private readonly alerts = new Map<string, Alert>();
  private readonly incidents = new Map<string, Incident>();

  async loadFromDocument(doc: OpsPilotDocument): Promise<void> {
    this.services.clear();
    this.alerts.clear();
    this.incidents.clear();
    for (const service of doc.services) {
      this.services.set(service.name, { ...service });
    }
    for (const alert of doc.alerts) {
      this.alerts.set(alert.id, { ...alert });
    }
    for (const incident of doc.incidents) {
      this.incidents.set(incident.id, incidentFromJson(incident));
    }
  }

  async loadFromJsonFile(path: string): Promise<void> {
    await this.loadFromDocument(await readDocument(path));
  }

  async upsertService(service: Service): Promise<void> {
    this.services.set(service.name, { ...service });
  }

  async upsertAlert(alert: Alert): Promise<void> {
    this.alerts.set(alert.id, { ...alert });
  }

  async getAlerts(status?: AlertStatus): Promise<Alert[]> {
    const all = [...this.alerts.values()];
    const filtered = status ? all.filter((alert) => alert.status === status) : all;
    return filtered.map((alert) => ({ ...alert }));
  }

  async getIncidents(): Promise<Incident[]> {
    return [...this.incidents.values()]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((incident) => ({ ...incident }));
  }

  async createIncident(data: {
    title: string;
    service: string;
    severity: Severity;
  }): Promise<Incident> {
    const incident: Incident = {
      id: `inc-${Date.now()}-${randomBytes(2).toString("hex")}`,
      title: data.title,
      service: data.service,
      severity: data.severity,
      status: "open",
      createdAt: new Date(),
      resolvedAt: null,
    };
    this.incidents.set(incident.id, incident);
    return { ...incident };
  }

  async resolveIncident(id: string): Promise<Incident> {
    const incident = this.incidents.get(id);
    if (!incident) {
      throw new IncidentNotFoundError(id);
    }
    incident.status = "resolved";
    incident.resolvedAt = new Date();
    return { ...incident };
  }
}
