import { IncompleteTraceEventError } from "../domain/errors.js";
import type {
  GraphNode,
  ProductionRoute,
  RequestLookup,
  TraceEvent,
} from "../domain/types.js";

const GRAPH_NODES = new Set<GraphNode>([
  "context",
  "router",
  "react",
  "plan-and-execute",
  "reflect",
  "team",
  "response",
]);

export function assertPersistableTrace(events: TraceEvent[]): void {
  for (const event of events) {
    if (event.node === undefined || !GRAPH_NODES.has(event.node)) {
      throw new IncompleteTraceEventError();
    }
  }
}

const PRODUCTION_ROUTES = new Set<ProductionRoute>([
  "react",
  "plan-and-execute",
  "reflect",
  "team",
]);

export function routeOf(events: TraceEvent[]): ProductionRoute | null {
  for (const event of events) {
    if (
      event.type === "route" &&
      event.route !== undefined &&
      PRODUCTION_ROUTES.has(event.route)
    ) {
      return event.route;
    }
  }
  return null;
}

export function toLookup(
  record: {
    requestId: string;
    conversationId: string | null;
    status: number;
    createdAt: Date;
    metrics: RequestLookup["metrics"];
  },
  trace: TraceEvent[],
): RequestLookup {
  return {
    requestId: record.requestId,
    conversationId: record.conversationId,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    metrics: record.metrics,
    trace,
  };
}
