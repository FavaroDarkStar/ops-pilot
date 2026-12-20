import type {
  Alert,
  AlertStatus,
  Incident,
  IncidentStatus,
  Runbook,
  Service,
  Severity,
} from "../domain/types.js";

export interface OpsStore {
  upsertService(service: Service): Promise<void>;
  upsertAlert(alert: Alert): Promise<void>;
  upsertRunbook(runbook: Runbook): Promise<void>;
  getAlerts(status?: AlertStatus): Promise<Alert[]>;
  getIncidents(status?: IncidentStatus): Promise<Incident[]>;
  createIncident(data: {
    title: string;
    service: string;
    severity: Severity;
  }): Promise<Incident>;
  resolveIncident(id: string, summary?: string | null): Promise<Incident>;
  getRunbook(service: string): Promise<Runbook>;
}
