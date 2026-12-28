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
  | "fallback"
  | "handoff";

export type GraphNode =
  | "context"
  | "router"
  | "react"
  | "plan-and-execute"
  | "reflect"
  | "team"
  | "response";

export type ProductionRoute = "react" | "plan-and-execute" | "reflect" | "team";

export type TeamRole = "analista" | "planejador" | "executor";

export type SupervisorNext = TeamRole | "done";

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
  brief?: string;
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

export interface RequestRecord {
  requestId: string;
  conversationId: string | null;
  status: number;
  createdAt: Date;
  metrics: ChatMetrics | null;
}

export interface TraceEventRecord {
  requestId: string;
  seq: number;
  node: GraphNode;
  payload: TraceEvent;
}

export interface RequestLookup {
  requestId: string;
  conversationId: string | null;
  status: number;
  createdAt: string;
  metrics: ChatMetrics | null;
  trace: TraceEvent[];
}

export type ObsLogLevel = "info" | "error";

export type ObsLogEventName =
  | "chat.start"
  | "chat.trace"
  | "chat.finish"
  | "chat.persist_error";

export interface ObsLogEvent {
  ts: string;
  level: ObsLogLevel;
  event: ObsLogEventName;
  requestId: string;
  type?: TraceEventType;
  node?: GraphNode;
  status?: number;
  conversationId?: string;
  llmCalls?: number;
  latencyMs?: number;
  promptTokens?: number;
}

export interface StatsFact {
  status: number;
  createdAt: Date;
  metrics: ChatMetrics | null;
  route: ProductionRoute | null;
}

export interface LatencyPercentiles {
  p50: number;
  p95: number;
}

export interface StatsGroup {
  total: number;
  errors: number;
  tokens: number;
  cost: number;
  latencyMs: LatencyPercentiles;
}

export interface BillableTurn {
  modelUsed: string | null;
  promptTokens: number;
  cost: number;
}

export interface RequestStats {
  since: string;
  total: number;
  errors: number;
  tokens: number;
  cost: number;
  latencyMs: LatencyPercentiles;
  byRoute: Record<string, StatsGroup>;
  byModel: Record<string, StatsGroup>;
}

export type PendingApprovalStatus =
  | "pending"
  | "approved"
  | "denied"
  | "consumed";

export interface PendingApproval {
  id: string;
  conversationId: string;
  message: string;
  userId: string | null;
  tool: string;
  toolArgs: Record<string, unknown>;
  summary: string;
  status: PendingApprovalStatus;
  requestId: string;
  createdAt: Date;
}

export interface PendingApprovalCreate {
  conversationId: string;
  message: string;
  userId: string | null;
  tool: string;
  toolArgs: Record<string, unknown>;
  summary: string;
  requestId: string;
}
