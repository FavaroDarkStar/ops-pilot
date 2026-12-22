import type {
  RequestLookup,
  RequestRecord,
  StatsFact,
  TraceEvent,
} from "../domain/types.js";

export interface RequestStore {
  save(record: RequestRecord, events: TraceEvent[]): Promise<void>;
  get(requestId: string): Promise<RequestLookup | null>;
  listSince(sinceMs: number): Promise<StatsFact[]>;
}
