export type AlertStatus = "firing" | "resolved";
export type Severity = "critical" | "high" | "medium" | "low";
export type IncidentStatus = "open" | "resolved";
export type ServiceTier = "critical" | "high" | "standard";
export type MessageRole = "user" | "assistant";
export type TraceEventType =
  | "thought"
  | "action"
  | "observation"
  | "plan"
  | "critique"
  | "answer";

export interface Service {
  name: string;
  tier: ServiceTier;
}

export interface Alert {
  id: string;
  service: string;
  description: string;
  severity: Severity;
  status: AlertStatus;
}

export interface Incident {
  id: string;
  title: string;
  service: string;
  severity: Severity;
  status: IncidentStatus;
  createdAt: Date;
  resolvedAt: Date | null;
  summary: string | null;
}

export interface Runbook {
  service: string;
  content: string;
}

export interface SeedPayload {
  services: Service[];
  alerts: Alert[];
  runbooks: Runbook[];
}

export interface ConversationMessage {
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: Date;
}

export interface Memory {
  id: string;
  userId: string;
  fact: string;
  createdAt: Date;
}

export interface RecallHit {
  id: string;
  userId: string;
  fact: string;
  score: number;
  createdAt: Date;
}

export interface LearningDecision {
  hasLearning: boolean;
  fact: string;
}

export interface TraceEvent {
  type: TraceEventType;
  content: string;
  tool?: string;
  toolArgs?: Record<string, unknown>;
  round?: number;
  approved?: boolean;
  timestampMs?: number;
}

export interface ExecutionMetrics {
  llmCalls: number;
  latencyMs: number;
}

export interface ChatMetrics extends ExecutionMetrics {
  historyMessages: number;
}

export interface StrategyResult {
  answer: string;
  trace: TraceEvent[];
  metrics: ExecutionMetrics;
}

export interface ReasoningStrategy {
  readonly name: string;
  run(input: string): Promise<StrategyResult>;
}
