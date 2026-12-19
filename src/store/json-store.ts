import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";

import { IncidentNotFoundError } from "../domain/errors.js";
import type { Alert, AlertStatus, Incident, Service, Severity } from "../domain/types.js";

import {
  type OpsPilotDocument,
  emptyDocument,
  incidentFromJson,
  incidentToJson,
  readDocument,
} from "./json-document.js";
import type { IStore } from "./store.js";

export class JsonFileStore implements IStore {
  private doc: OpsPilotDocument = emptyDocument();

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    this.doc = await readDocument(this.filePath);
  }

  async getAlerts(status?: AlertStatus): Promise<Alert[]> {
    const all = this.doc.alerts;
    const filtered = status ? all.filter((alert) => alert.status === status) : all;
    return filtered.map((alert) => ({ ...alert }));
  }

  async getIncidents(): Promise<Incident[]> {
    return this.doc.incidents
      .map(incidentFromJson)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async upsertService(service: Service): Promise<void> {
    const index = this.doc.services.findIndex((item) => item.name === service.name);
    if (index >= 0) {
      this.doc.services[index] = { ...service };
    } else {
      this.doc.services.push({ ...service });
    }
    await this.persist();
  }

  async upsertAlert(alert: Alert): Promise<void> {
    const index = this.doc.alerts.findIndex((item) => item.id === alert.id);
    if (index >= 0) {
      this.doc.alerts[index] = { ...alert };
    } else {
      this.doc.alerts.push({ ...alert });
    }
    await this.persist();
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
    this.doc.incidents.push(incidentToJson(incident));
    await this.persist();
    return { ...incident };
  }

  async resolveIncident(id: string): Promise<Incident> {
    const index = this.doc.incidents.findIndex((item) => item.id === id);
    if (index < 0) {
      throw new IncidentNotFoundError(id);
    }
    const current = incidentFromJson(this.doc.incidents[index]);
    current.status = "resolved";
    current.resolvedAt = new Date();
    this.doc.incidents[index] = incidentToJson(current);
    await this.persist();
    return { ...current };
  }

  private async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.doc, null, 2)}\n`, "utf8");
  }
}
