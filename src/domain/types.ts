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
  | "answer"
  | "summarize"
  | "route"
  | "fallback";

export type GraphNode =
  | "context"
  | "router"
  | "react"
  | "plan-and-execute"
  | "reflect"
  | "response";

export type ProductionRoute = "react" | "plan-and-execute" | "reflect";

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

export interface ConversationSummary {
  conversationId: string;
  summary: string;
  coveredCount: number;
  updatedAt: Date;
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
  node?: GraphNode;
  route?: ProductionRoute;
  reason?: string;
  override?: boolean;
  from?: string;
  to?: string;
}

export interface ContextBreakdown {
  currentMessage: number;
  history: number;
  memories: number;
}

export interface ExecutionMetrics {
  llmCalls: number;
  latencyMs: number;
  promptTokens?: number;
}

export interface ChatMetrics extends ExecutionMetrics {
  historyMessages: number;
  promptTokens: number;
  contextBreakdown: ContextBreakdown;
  modelUsed: string;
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
