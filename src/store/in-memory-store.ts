import { randomBytes } from "node:crypto";

import { IncidentNotFoundError, RunbookNotFoundError } from "../domain/errors.js";
import type {
  Alert,
  AlertStatus,
  Incident,
  IncidentStatus,
  Runbook,
  Service,
  Severity,
} from "../domain/types.js";

import { readSeedPayload } from "./seed.js";
import type { OpsStore } from "./store.js";

export class MemoryStore implements OpsStore {
  private readonly services = new Map<string, Service>();
  private readonly alerts = new Map<string, Alert>();
  private readonly incidents = new Map<string, Incident>();
  private readonly runbooks = new Map<string, Runbook>();

  async loadFromJsonFile(path: string): Promise<void> {
    const payload = await readSeedPayload(path);
    this.services.clear();
    this.alerts.clear();
    this.incidents.clear();
    this.runbooks.clear();
    for (const service of payload.services) {
      this.services.set(service.name, { ...service });
    }
    for (const alert of payload.alerts) {
      this.alerts.set(alert.id, { ...alert });
    }
    for (const runbook of payload.runbooks) {
      this.runbooks.set(runbook.service, { ...runbook });
    }
  }

  async upsertService(service: Service): Promise<void> {
    if (!this.services.has(service.name)) {
      this.services.set(service.name, { ...service });
    }
  }

  async upsertAlert(alert: Alert): Promise<void> {
    if (!this.alerts.has(alert.id)) {
      this.alerts.set(alert.id, { ...alert });
    }
  }

  async upsertRunbook(runbook: Runbook): Promise<void> {
    if (!this.runbooks.has(runbook.service)) {
      this.runbooks.set(runbook.service, { ...runbook });
    }
  }

  async getAlerts(status?: AlertStatus): Promise<Alert[]> {
    const all = [...this.alerts.values()];
    const filtered = status ? all.filter((alert) => alert.status === status) : all;
    return filtered.map((alert) => ({ ...alert }));
  }

  async getIncidents(status?: IncidentStatus): Promise<Incident[]> {
    const all = [...this.incidents.values()];
    const filtered = status ? all.filter((incident) => incident.status === status) : all;
    return filtered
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
      summary: null,
    };
    this.incidents.set(incident.id, incident);
    return { ...incident };
  }

  async resolveIncident(id: string, summary?: string | null): Promise<Incident> {
    const incident = this.incidents.get(id);
    if (!incident) {
      throw new IncidentNotFoundError(id);
    }
    incident.status = "resolved";
    incident.resolvedAt = new Date();
    incident.summary = summary ?? null;
    return { ...incident };
  }

  async getRunbook(service: string): Promise<Runbook> {
    const runbook = this.runbooks.get(service);
    if (!runbook) {
      throw new RunbookNotFoundError(service);
    }
    return { ...runbook };
  }
}
