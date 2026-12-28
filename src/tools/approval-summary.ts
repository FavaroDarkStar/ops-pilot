import { OPEN_INCIDENT_TOOL_NAME } from "./open-incident.js";
import { RESOLVE_INCIDENT_TOOL_NAME } from "./resolve-incident.js";

export function formatApprovalSummary(
  tool: string,
  toolArgs: Record<string, unknown>,
): string {
  if (tool === OPEN_INCIDENT_TOOL_NAME) {
    const title =
      typeof toolArgs.title === "string" ? toolArgs.title : "incidente";
    const service =
      typeof toolArgs.service === "string" ? toolArgs.service : "serviço";
    const severity =
      typeof toolArgs.severity === "string" ? toolArgs.severity : "";
    return `Abrir incidente «${title}» em ${service}${severity ? ` (${severity})` : ""}`;
  }
  if (tool === RESOLVE_INCIDENT_TOOL_NAME) {
    const id = typeof toolArgs.id === "string" ? toolArgs.id : "incidente";
    return `Resolver incidente ${id}`;
  }
  return `Executar ação ${tool}`;
}