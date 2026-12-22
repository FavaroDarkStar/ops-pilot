import type {
  RequestLookup,
  RequestRecord,
  StatsFact,
  TraceEvent,
} from "../domain/types.js";

import type { RequestStore } from "./request-store.js";
import { assertPersistableTrace, routeOf, toLookup } from "./trace-persist.js";

export class MemoryRequestStore implements RequestStore {
  private readonly records = new Map<string, RequestRecord>();
  private readonly traces = new Map<string, TraceEvent[]>();

  async save(record: RequestRecord, events: TraceEvent[]): Promise<void> {
    assertPersistableTrace(events);
    this.records.set(record.requestId, {
      ...record,
      createdAt: new Date(record.createdAt.getTime()),
      metrics: record.metrics === null ? null : { ...record.metrics },
    });
    this.traces.set(
      record.requestId,
      events.map((event) => ({ ...event })),
    );
  }

  async get(requestId: string): Promise<RequestLookup | null> {
    const record = this.records.get(requestId);
    if (record === undefined) {
      return null;
    }
    return toLookup(record, this.traces.get(requestId) ?? []);
  }

  async listSince(sinceMs: number): Promise<StatsFact[]> {
    const facts: StatsFact[] = [];
    for (const record of this.records.values()) {
      if (record.createdAt.getTime() < sinceMs) {
        continue;
      }
      facts.push({
        status: record.status,
        createdAt: new Date(record.createdAt.getTime()),
        metrics: record.metrics === null ? null : { ...record.metrics },
        route: routeOf(this.traces.get(record.requestId) ?? []),
      });
    }
    return facts;
  }
}
