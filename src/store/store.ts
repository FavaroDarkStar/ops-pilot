import type { Alert, AlertStatus, Incident, Service, Severity } from "../domain/types.js";

export interface IStore {
  upsertService(service: Service): Promise<void>;
  upsertAlert(alert: Alert): Promise<void>;
  getAlerts(status?: AlertStatus): Promise<Alert[]>;
  getIncidents(): Promise<Incident[]>;
  createIncident(data: {
    title: string;
    service: string;
    severity: Severity;
  }): Promise<Incident>;
  resolveIncident(id: string): Promise<Incident>;
}
