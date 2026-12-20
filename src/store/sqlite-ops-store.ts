import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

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

import type { OpsStore } from "./store.js";

const DDL = `
CREATE TABLE IF NOT EXISTS services (
  name TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('critical', 'high', 'standard'))
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL CHECK (status IN ('firing', 'resolved'))
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  service TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  summary TEXT
);

CREATE TABLE IF NOT EXISTS runbooks (
  service TEXT PRIMARY KEY,
  content TEXT NOT NULL
);
`;

interface AlertRow {
  id: string;
  service: string;
  description: string;
  severity: string;
  status: string;
}

interface IncidentRow {
  id: string;
  title: string;
  service: string;
  severity: string;
  status: string;
  created_at: number;
  resolved_at: number | null;
  summary: string | null;
}

interface RunbookRow {
  service: string;
  content: string;
}

function toAlert(row: AlertRow): Alert {
  return {
    id: row.id,
    service: row.service,
    description: row.description,
    severity: row.severity as Severity,
    status: row.status as AlertStatus,
  };
}

function toIncident(row: IncidentRow): Incident {
  return {
    id: row.id,
    title: row.title,
    service: row.service,
    severity: row.severity as Severity,
    status: row.status as IncidentStatus,
    createdAt: new Date(Number(row.created_at)),
    resolvedAt: row.resolved_at == null ? null : new Date(Number(row.resolved_at)),
    summary: row.summary ?? null,
  };
}

function toRunbook(row: RunbookRow): Runbook {
  return { service: row.service, content: row.content };
}

export class SqliteOpsStore implements OpsStore {
  /** @internal */
  readonly database: DatabaseSync;

  private readonly insertService: StatementSync;
  private readonly insertAlert: StatementSync;
  private readonly insertRunbook: StatementSync;
  private readonly selectAlerts: StatementSync;
  private readonly selectAlertsByStatus: StatementSync;
  private readonly selectIncidents: StatementSync;
  private readonly selectIncidentsByStatus: StatementSync;
  private readonly selectIncidentById: StatementSync;
  private readonly insertIncident: StatementSync;
  private readonly updateIncidentResolved: StatementSync;
  private readonly selectRunbook: StatementSync;

  constructor(path: string = process.env.OPSPILOT_DB ?? "./data/opspilot.db") {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.database = new DatabaseSync(path);
    this.database.exec(DDL);

    this.insertService = this.database.prepare(
      "INSERT OR IGNORE INTO services (name, tier) VALUES (?, ?)",
    );
    this.insertAlert = this.database.prepare(
      "INSERT OR IGNORE INTO alerts (id, service, description, severity, status) VALUES (?, ?, ?, ?, ?)",
    );
    this.insertRunbook = this.database.prepare(
      "INSERT OR IGNORE INTO runbooks (service, content) VALUES (?, ?)",
    );
    this.selectAlerts = this.database.prepare(
      "SELECT id, service, description, severity, status FROM alerts ORDER BY id ASC",
    );
    this.selectAlertsByStatus = this.database.prepare(
      "SELECT id, service, description, severity, status FROM alerts WHERE status = ? ORDER BY id ASC",
    );
    this.selectIncidents = this.database.prepare(
      "SELECT id, title, service, severity, status, created_at, resolved_at, summary FROM incidents ORDER BY created_at ASC",
    );
    this.selectIncidentsByStatus = this.database.prepare(
      "SELECT id, title, service, severity, status, created_at, resolved_at, summary FROM incidents WHERE status = ? ORDER BY created_at ASC",
    );
    this.selectIncidentById = this.database.prepare(
      "SELECT id, title, service, severity, status, created_at, resolved_at, summary FROM incidents WHERE id = ?",
    );
    this.insertIncident = this.database.prepare(
      "INSERT INTO incidents (id, title, service, severity, status, created_at, resolved_at, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    this.updateIncidentResolved = this.database.prepare(
      "UPDATE incidents SET status = ?, resolved_at = ?, summary = ? WHERE id = ?",
    );
    this.selectRunbook = this.database.prepare(
      "SELECT service, content FROM runbooks WHERE service = ?",
    );
  }

  close(): void {
    this.database.close();
  }

  async upsertService(service: Service): Promise<void> {
    this.insertService.run(service.name, service.tier);
  }

  async upsertAlert(alert: Alert): Promise<void> {
    this.insertAlert.run(
      alert.id,
      alert.service,
      alert.description,
      alert.severity,
      alert.status,
    );
  }

  async upsertRunbook(runbook: Runbook): Promise<void> {
    this.insertRunbook.run(runbook.service, runbook.content);
  }

  async getAlerts(status?: AlertStatus): Promise<Alert[]> {
    const rows = (
      status ? this.selectAlertsByStatus.all(status) : this.selectAlerts.all()
    ) as unknown as AlertRow[];
    return rows.map(toAlert);
  }

  async getIncidents(status?: IncidentStatus): Promise<Incident[]> {
    const rows = (
      status ? this.selectIncidentsByStatus.all(status) : this.selectIncidents.all()
    ) as unknown as IncidentRow[];
    return rows.map(toIncident);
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
    this.insertIncident.run(
      incident.id,
      incident.title,
      incident.service,
      incident.severity,
      incident.status,
      incident.createdAt.getTime(),
      null,
      null,
    );
    return { ...incident };
  }

  async resolveIncident(id: string, summary?: string | null): Promise<Incident> {
    const existing = this.selectIncidentById.get(id) as unknown as IncidentRow | undefined;
    if (!existing) {
      throw new IncidentNotFoundError(id);
    }
    const resolvedAt = new Date();
    const nextSummary = summary ?? null;
    this.updateIncidentResolved.run("resolved", resolvedAt.getTime(), nextSummary, id);
    return {
      ...toIncident(existing),
      status: "resolved",
      resolvedAt,
      summary: nextSummary,
    };
  }

  async getRunbook(service: string): Promise<Runbook> {
    const row = this.selectRunbook.get(service) as unknown as RunbookRow | undefined;
    if (!row) {
      throw new RunbookNotFoundError(service);
    }
    return toRunbook(row);
  }
}
