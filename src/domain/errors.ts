import type { TraceEvent } from "./types.js";

export class IncidentNotFoundError extends Error {
  constructor(id: string) {
    super(`Incident not found: ${id}`);
    this.name = "IncidentNotFoundError";
  }
}

export class RunbookNotFoundError extends Error {
  constructor(service: string) {
    super(`Runbook not found: ${service}`);
    this.name = "RunbookNotFoundError";
  }
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export class CliParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliParseError";
  }
}

export class UnknownStrategyError extends Error {
  readonly strategy: string;

  constructor(strategy: string) {
    super(`Unknown strategy: ${strategy}`);
    this.name = "UnknownStrategyError";
    this.strategy = strategy;
  }
}

export class ChatTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`Chat timed out after ${timeoutMs}ms`);
    this.name = "ChatTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export class ConversationNotFoundError extends Error {
  readonly conversationId: string;

  constructor(conversationId: string) {
    super(`Conversation not found: ${conversationId}`);
    this.name = "ConversationNotFoundError";
    this.conversationId = conversationId;
  }
}

export class InvalidMemoryFactError extends Error {
  constructor() {
    super("Memory fact must be a non-empty string");
    this.name = "InvalidMemoryFactError";
  }
}

export class SecretMemoryFactError extends Error {
  constructor() {
    super("Memory fact must not contain a secret");
    this.name = "SecretMemoryFactError";
  }
}

export class MemoryNotFoundError extends Error {
  readonly memoryId: string;
  readonly userId: string;

  constructor(userId: string, memoryId: string) {
    super(`Memory not found: ${memoryId}`);
    this.name = "MemoryNotFoundError";
    this.userId = userId;
    this.memoryId = memoryId;
  }
}

export class InvalidRouteDecisionError extends Error {
  constructor(message = "Invalid route decision") {
    super(message);
    this.name = "InvalidRouteDecisionError";
  }
}

export class InvalidSupervisorDecisionError extends Error {
  constructor(message = "Invalid supervisor decision") {
    super(message);
    this.name = "InvalidSupervisorDecisionError";
  }
}

export class ModelUnavailableError extends Error {
  constructor(message = "Model unavailable") {
    super(message);
    this.name = "ModelUnavailableError";
  }
}

export class RequestNotFoundError extends Error {
  readonly requestId: string;

  constructor(requestId: string) {
    super(`Request not found: ${requestId}`);
    this.name = "RequestNotFoundError";
    this.requestId = requestId;
  }
}

export class IncompleteTraceEventError extends Error {
  constructor(message = "Trace event is missing a valid node") {
    super(message);
    this.name = "IncompleteTraceEventError";
  }
}

export class ApprovalPendingError extends Error {
  readonly pendingApprovalId: string;
  readonly conversationId: string;
  readonly summary: string;
  readonly tool: string;
  readonly toolArgs: Record<string, unknown>;
  readonly partialTrace: TraceEvent[];

  constructor(input: {
    pendingApprovalId: string;
    conversationId: string;
    summary: string;
    tool: string;
    toolArgs: Record<string, unknown>;
    partialTrace?: TraceEvent[];
  }) {
    super("Tool execution requires human approval");
    this.name = "ApprovalPendingError";
    this.pendingApprovalId = input.pendingApprovalId;
    this.conversationId = input.conversationId;
    this.summary = input.summary;
    this.tool = input.tool;
    this.toolArgs = input.toolArgs;
    this.partialTrace = input.partialTrace ?? [];
  }
}

export class ApprovalNotFoundError extends Error {
  readonly pendingApprovalId: string;

  constructor(pendingApprovalId: string) {
    super(`Pending approval not found: ${pendingApprovalId}`);
    this.name = "ApprovalNotFoundError";
    this.pendingApprovalId = pendingApprovalId;
  }
}

export class ApprovalAlreadyDecidedError extends Error {
  readonly pendingApprovalId: string;

  constructor(pendingApprovalId: string) {
    super(`Pending approval already decided: ${pendingApprovalId}`);
    this.name = "ApprovalAlreadyDecidedError";
    this.pendingApprovalId = pendingApprovalId;
  }
}
