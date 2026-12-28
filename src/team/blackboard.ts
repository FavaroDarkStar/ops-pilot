import type { TeamRole } from "../domain/types.js";

export interface Blackboard {
  pedido: string;
  findings: string;
  plan: string;
  results: string;
  notes: string;
}

export function emptyBlackboard(pedido: string): Blackboard {
  return {
    pedido,
    findings: "",
    plan: "",
    results: "",
    notes: "",
  };
}

export function blackboardAsText(blackboard: Blackboard): string {
  const lines = [`Pedido: ${blackboard.pedido}`];
  if (blackboard.findings.trim()) {
    lines.push(`Achados:\n${blackboard.findings.trim()}`);
  }
  if (blackboard.plan.trim()) {
    lines.push(`Plano:\n${blackboard.plan.trim()}`);
  }
  if (blackboard.results.trim()) {
    lines.push(`Resultados:\n${blackboard.results.trim()}`);
  }
  if (blackboard.notes.trim()) {
    lines.push(`Notas:\n${blackboard.notes.trim()}`);
  }
  return lines.join("\n\n");
}

export function applyRoleOutput(
  blackboard: Blackboard,
  role: TeamRole,
  text: string,
): Blackboard {
  const value = text.trim();
  if (role === "analista") {
    return { ...blackboard, findings: value };
  }
  if (role === "planejador") {
    return { ...blackboard, plan: value };
  }
  return { ...blackboard, results: value };
}

export function recordNote(blackboard: Blackboard, note: string): Blackboard {
  const next = note.trim();
  if (!next) {
    return blackboard;
  }
  const notes = blackboard.notes.trim()
    ? `${blackboard.notes.trim()}\n${next}`
    : next;
  return { ...blackboard, notes };
}

export function answerFromBlackboard(
  blackboard: Blackboard,
  brief: string,
): string {
  const fromBrief = brief.trim();
  if (fromBrief) {
    return fromBrief;
  }
  const parts = [blackboard.findings, blackboard.plan, blackboard.results]
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 0) {
    return parts.join("\n\n");
  }
  return blackboard.pedido.trim() || "turno encerrado sem achados no quadro";
}
